// Video 9:16 dari voice over (tab Voice Over & Video): tiap adegan digambar di <canvas> (latar warna / gambar / klip,
// teks layar, subtitle, disclaimer di adegan terakhir) lalu direkam real-time dengan MediaRecorder bersama suaranya.
// MP4 di Chrome/Edge baru & Safari, selain itu WebM. Semua di browser; file tidak dikirim ke server.
export const W = 1080, H = 1920;

export function videoType() {
  for (const t of ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"])
    if (window.MediaRecorder && MediaRecorder.isTypeSupported(t)) return t;
  return "";
}

/** File gambar/video -> { kind, el } untuk latar adegan. */
export function loadBg(file) {
  const url = URL.createObjectURL(file), vid = /^video\//.test(file.type);
  return new Promise((ok, no) => {
    const el = vid ? document.createElement("video") : new Image();
    const fail = () => { URL.revokeObjectURL(url); no(new Error("File latar tidak bisa dibaca: " + file.name)); };
    if (vid) { el.muted = true; el.loop = true; el.playsInline = true; el.preload = "auto"; el.onloadeddata = () => ok({ kind: "vid", el, url }); }
    else el.onload = () => ok({ kind: "img", el, url });
    el.onerror = fail; el.src = url;
  });
}

function lines(ctx, text, maxW) {
  const out = []; let line = "";
  for (const w of String(text || "").split(/\s+/).filter(Boolean)) {
    const t = line ? line + " " + w : w;
    if (line && ctx.measureText(t).width > maxW) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}
function round(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
const sceneAt = (tl, t) => { const i = tl.findIndex((s) => t < s.end); return i < 0 ? tl.length - 1 : i; };

/** Satu frame pada detik t. o = { tl, cues, bgs[], color, end (teks penutup) } */
export function drawFrame(ctx, t, o) {
  const i = sceneAt(o.tl, t), s = o.tl[i], bg = o.bgs[i], p = Math.min(1, Math.max(0, (t - s.start) / Math.max(0.1, s.end - s.start)));
  ctx.save(); ctx.fillStyle = o.color || "#1F634F"; ctx.fillRect(0, 0, W, H);
  if (bg) {
    const ew = bg.kind === "vid" ? bg.el.videoWidth : bg.el.naturalWidth, eh = bg.kind === "vid" ? bg.el.videoHeight : bg.el.naturalHeight;
    if (ew && eh) { const z = Math.max(W / ew, H / eh) * (1 + 0.06 * p), w = ew * z, h = eh * z; ctx.drawImage(bg.el, (W - w) / 2, (H - h) / 2, w, h); }
    ctx.fillStyle = "rgba(0,0,0,.38)"; ctx.fillRect(0, 0, W, H);
  }
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff";
  // teks layar: muncul membesar 0,35 dtk pertama adegan
  if (s.onscreen) {
    const a = Math.min(1, (t - s.start) / 0.35), e = 1 - (1 - a) ** 3, sc = 0.9 + 0.1 * e;
    ctx.font = "800 92px Inter, system-ui, sans-serif";
    const ls = lines(ctx, s.onscreen, 900), lh = 108, y0 = H * 0.3 - (ls.length - 1) * lh / 2;
    ctx.save(); ctx.globalAlpha = e; ctx.translate(W / 2, H * 0.3); ctx.scale(sc, sc); ctx.translate(-W / 2, -H * 0.3);
    ctx.shadowColor = "rgba(0,0,0,.35)"; ctx.shadowBlur = 24;
    ls.forEach((l, k) => ctx.fillText(l, W / 2, y0 + k * lh));
    ctx.restore();
  }
  // subtitle: kotak gelap di bawah
  const c = o.cues.find((x) => t >= x.start && t < x.end);
  if (c) {
    ctx.font = "800 60px Inter, system-ui, sans-serif";
    const ls = lines(ctx, c.text, 880), lh = 74, bw = Math.min(980, Math.max(...ls.map((l) => ctx.measureText(l).width)) + 64), bh = ls.length * lh + 36, by = H * 0.76 - bh / 2;
    ctx.fillStyle = "rgba(0,0,0,.62)"; round(ctx, (W - bw) / 2, by, bw, bh, 22); ctx.fill();
    ctx.fillStyle = "#fff"; ls.forEach((l, k) => ctx.fillText(l, W / 2, by + 18 + lh / 2 + k * lh));
  }
  // teks penutup (disclaimer) di adegan terakhir
  if (o.end && i === o.tl.length - 1) {
    ctx.font = "400 30px Inter, system-ui, sans-serif";
    const ls = lines(ctx, o.end, 960).slice(0, 4), lh = 40, top = H - 60 - ls.length * lh;
    ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.fillRect(0, top - 24, W, H - top + 24);
    ctx.fillStyle = "rgba(255,255,255,.92)"; ls.forEach((l, k) => ctx.fillText(l, W / 2, top + lh / 2 + k * lh));
  }
  ctx.restore();
}

/** Rekam video. Panggil langsung dari klik (AudioContext butuh gestur). o = { tl, cues, bgs, color, end, pcm, rate, dur }; onTick(0..1). */
export async function record(canvas, o, onTick) {
  const type = videoType();
  if (!type) throw new Error("Browser ini tidak bisa merekam video. Pakai Chrome atau Edge versi terbaru.");
  const ac = new AudioContext();
  try {
    await document.fonts.load("800 92px Inter").catch(() => {});
    const ctx = canvas.getContext("2d"), buf = ac.createBuffer(1, o.pcm.length, o.rate), ch = buf.getChannelData(0);
    for (let i = 0; i < o.pcm.length; i++) ch[i] = o.pcm[i] / 32768;
    const src = ac.createBufferSource(), dest = ac.createMediaStreamDestination(); src.buffer = buf; src.connect(dest);
    const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8e6, audioBitsPerSecond: 128e3 }), parts = [];
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    const stopped = new Promise((ok) => { rec.onstop = ok; });
    drawFrame(ctx, 0, o);
    await ac.resume();
    rec.start(500);
    const t0 = ac.currentTime + 0.1; src.start(t0);
    let at = -1;
    await new Promise((ok) => {
      const tick = () => {
        const t = Math.max(0, ac.currentTime - t0);
        if (t >= o.dur + 0.4) return ok();
        const i = sceneAt(o.tl, t);
        if (i !== at) { o.bgs.forEach((b, k) => { if (b && b.kind === "vid") { if (k === i) { b.el.currentTime = 0; b.el.play().catch(() => {}); } else b.el.pause(); } }); at = i; }
        drawFrame(ctx, t, o); if (onTick) onTick(Math.min(1, t / o.dur));
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    rec.stop(); await stopped;
    stream.getTracks().forEach((x) => x.stop());
    o.bgs.forEach((b) => { if (b && b.kind === "vid") b.el.pause(); });
    return new Blob(parts, { type: type.split(";")[0] });
  } finally { ac.close().catch(() => {}); }
}
