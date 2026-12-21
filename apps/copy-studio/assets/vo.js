// Voice over Naskah Reels: jawaban Gemini TTS (diteruskan /api/tts) -> PCM 16-bit -> MP3 di browser (lamejs dari cdnjs).
// Jangan sentuh DOM di level atas modul (diimpor juga oleh tes Node).
const LAME = "https://cdnjs.cloudflare.com/ajax/libs/lamejs/1.2.1/lame.min.js";
let lameP;
export const lame = () => (lameP = lameP || new Promise((ok, no) => {
  const s = document.createElement("script"); s.src = LAME;
  s.onload = () => ok(window.lamejs); s.onerror = () => { lameP = null; no(new Error("Gagal memuat pengubah MP3. Coba lagi.")); };
  document.head.appendChild(s);
}));

/** Teks yang dibacakan: voice over tiap adegan, dipisah baris kosong. */
export const voText = (scenes) => (scenes || []).map((s) => String((s && s.voiceover) || "").trim()).filter(Boolean).join("\n\n");

/** Jawaban generateContent -> { bytes: Uint8Array, mime } (audio base64 di inlineData). */
export function audioOf(j) {
  const parts = ((((j && j.candidates) || [])[0] || {}).content || {}).parts || [], p = parts.find((x) => x && x.inlineData && x.inlineData.data);
  if (!p) throw new Error("Gemini tidak mengirim audio. Coba lagi.");
  const bin = atob(p.inlineData.data), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, mime: String(p.inlineData.mimeType || "") };
}

/** WAV (RIFF, 16-bit) atau PCM L16 mentah (model lama, "audio/L16;rate=24000") -> { pcm: Int16Array mono, rate }. */
export function pcmOf(bytes, mime) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), tag = (o) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (bytes.length > 12 && tag(0) === "RIFF" && tag(8) === "WAVE") {
    let ch = 1, rate = 24000, bits = 16;
    for (let o = 12; o + 8 <= bytes.length;) {
      const id = tag(o), size = v.getUint32(o + 4, true), d = o + 8;
      if (id === "fmt ") { ch = v.getUint16(d + 2, true); rate = v.getUint32(d + 4, true); bits = v.getUint16(d + 14, true); }
      if (id === "data") {
        if (bits !== 16) throw new Error("Format audio tidak didukung (" + bits + "-bit).");
        const n = Math.floor(Math.min(size, bytes.length - d) / 2 / ch), pcm = new Int16Array(n);
        for (let i = 0; i < n; i++) pcm[i] = v.getInt16(d + i * 2 * ch, true); // kanal pertama saja
        return { pcm, rate };
      }
      o = d + size + (size & 1);
    }
    throw new Error("Audio WAV tidak berisi data suara.");
  }
  const rate = Number((/rate=(\d+)/i.exec(mime) || [])[1]) || 24000, n = Math.floor(bytes.length / 2), pcm = new Int16Array(n);
  for (let i = 0; i < n; i++) pcm[i] = v.getInt16(i * 2, true);
  return { pcm, rate };
}

/** PCM mono -> Blob MP3 128 kbps. L = window.lamejs (atau tiruan di tes). */
export function toMp3(L, pcm, rate) {
  const enc = new L.Mp3Encoder(1, rate, 128), out = [];
  for (let i = 0; i < pcm.length; i += 1152) { const b = enc.encodeBuffer(pcm.subarray(i, i + 1152)); if (b.length) out.push(new Uint8Array(b)); }
  const end = enc.flush(); if (end.length) out.push(new Uint8Array(end));
  return new Blob(out, { type: "audio/mpeg" });
}

/* ---------- waktu adegan & subtitle untuk video / paket CapCut ---------- */
/** Paragraf teks -> adegan. Teks layar & visual ikut dari naskah Reels bila jumlah adegannya sama dengan jumlah paragraf. */
export function scenesOf(text, base) {
  const ps = String(text || "").split(/\n\s*\n/).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  const b = (Array.isArray(base) ? base : []).filter((s) => s && String(s.voiceover || "").trim()), same = b.length === ps.length;
  return ps.map((p, i) => ({ voiceover: p, onscreen: same ? String(b[i].onscreen || "") : "", visual: same ? String(b[i].visual || "") : "" }));
}

/** Jeda diam di suara (jendela 20 ms, ≥ minMs) -> [{ at: detik tengah jeda, len }]. */
export function silences(pcm, rate, minMs = 180) {
  const win = Math.max(1, Math.round(rate * 0.02)), rms = [];
  for (let i = 0; i < pcm.length; i += win) { let s = 0, n = Math.min(win, pcm.length - i); for (let k = 0; k < n; k++) s += pcm[i + k] * pcm[i + k]; rms.push(Math.sqrt(s / n)); }
  const peak = Math.max(1, ...rms), thr = Math.max(300, peak * 0.05), out = [], need = Math.ceil(minMs / 20);
  for (let i = 0; i < rms.length;) {
    if (rms[i] >= thr) { i++; continue; }
    let j = i; while (j < rms.length && rms[j] < thr) j++;
    if (j - i >= need && i > 0 && j < rms.length) out.push({ at: ((i + j) / 2) * win / rate, len: (j - i) * win / rate });
    i = j;
  }
  return out;
}

// batas perkiraan digeser ke jeda terdekat dalam radius r (di antara lo dan hi)
const snap = (t, gaps, r, lo, hi) => { let best = t, d = r; for (const g of gaps) { const e = Math.abs(g.at - t); if (e <= d && g.at > lo && g.at < hi) { d = e; best = g.at; } } return best; };

/** Adegan -> [{ ...adegan, start, end }]: dibagi menurut panjang teks, batasnya digeser ke jeda bicara terdekat. */
export function timeline(scenes, dur, gaps = []) {
  const w = scenes.map((s) => Math.max(1, s.voiceover.length)), total = w.reduce((a, b) => a + b, 0);
  let acc = 0, prev = 0;
  return scenes.map((s, i) => {
    acc += w[i];
    const est = dur * acc / total, end = i === scenes.length - 1 ? dur : snap(est, gaps, Math.max(1.2, dur * w[i] / total * 0.25), prev + 0.3, dur - 0.3);
    const r = { ...s, start: prev, end }; prev = end; return r;
  });
}

/** Potong teks adegan jadi baris subtitle pendek (≤ 7 kata / ±38 karakter, utamakan putus di tanda baca), waktu ikut jeda bicara. */
export function cuesOf(tl, gaps = []) {
  const out = [];
  for (const s of tl) {
    const chunks = [], words = s.voiceover.split(/\s+/).filter(Boolean);
    let cur = [];
    for (const wd of words) {
      cur.push(wd); const len = cur.join(" ").length;
      if (cur.length >= 7 || len >= 38 || (len >= 22 && /[,.!?;:]$/.test(wd))) { chunks.push(cur.join(" ")); cur = []; }
    }
    if (cur.length) chunks.push(cur.join(" "));
    const total = chunks.reduce((a, c) => a + c.length, 0) || 1, span = s.end - s.start;
    let acc = 0, prev = s.start;
    chunks.forEach((c, i) => {
      acc += c.length;
      const end = i === chunks.length - 1 ? s.end : snap(s.start + span * acc / total, gaps, 0.5, prev + 0.4, s.end - 0.4);
      out.push({ start: prev, end, text: c }); prev = end;
    });
  }
  return out;
}

const stamp = (t) => { const ms = Math.round(Math.max(0, t) * 1000), p = (n, l = 2) => String(n).padStart(l, "0"); return p(Math.floor(ms / 3600000)) + ":" + p(Math.floor(ms / 60000) % 60) + ":" + p(Math.floor(ms / 1000) % 60) + "," + p(ms % 1000, 3); };
/** Baris subtitle -> isi file .srt */
export const srt = (cues) => cues.map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`).join("\n");

/** Daftar adegan untuk tim produksi (adegan.txt di paket CapCut). */
export const sceneSheet = (tl) => tl.map((s, i) => `Adegan ${i + 1} (${s.start.toFixed(1)}–${s.end.toFixed(1)} dtk)` + (s.visual ? `\n  Visual: ${s.visual}` : "") + (s.onscreen ? `\n  Teks layar: ${s.onscreen}` : "") + `\n  VO: ${s.voiceover}`).join("\n\n") + "\n";
