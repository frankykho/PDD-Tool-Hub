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
