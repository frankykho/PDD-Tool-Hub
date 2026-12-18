// =============================================================================
//  EDITOR ANOTASI SCREENSHOT — dipakai submit.html dan admin.html
// =============================================================================
//  annotate(file) membuka jendela editor di atas halaman: kotak, sorot hijau,
//  panah, nomor langkah, sensor (blur kotak-kotak) untuk menutup data pribadi,
//  dan fokus (bagian yang tampil diperbesar di tutorial; tidak digambar).
//  Hasilnya { file, focus }: file PNG baru (lalu dikecilkan compressImage) atau
//  file asli bila tanpa coretan; focus {x,y,w,h} pecahan 0-1 atau null.
//  pickFocus(src, focus) = editor fokus saja untuk gambar yang sudah tayang.
// =============================================================================

const RED = '#E5322D', GREEN = '#16A34A', GREEN_FILL = 'rgba(22,163,74,.12)';
const MIN_FOCUS = 0.15;
// ukuran coretan (pengali tebal garis, besar nomor, kotak sensor); pilihan terakhir diingat browser
const SIZES = [['Tipis', .6], ['Sedang', 1], ['Tebal', 1.6], ['Sangat tebal', 2.3]], SIZE_KEY = 'ann-size';   // sisi kotak fokus minimal 15% lebar gambar (perbesaran maks ±6x)
const MAX_W = 1600;   // kanvas kerja; hasil akhir tetap dikecilkan ke 1080px oleh compressImage

function css(){
  if(document.getElementById('ann-css')) return;
  const s = document.createElement('style');
  s.id = 'ann-css';
  s.textContent = `
  .ann-bg{position:fixed;inset:0;background:rgba(10,16,13,.72);z-index:9999;display:flex;align-items:center;justify-content:center;padding:12px}
  .ann{background:#fff;color:#17251d;border-radius:14px;max-width:min(980px,100%);max-height:100%;display:flex;flex-direction:column;overflow:hidden;font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif}
  .ann-bar{display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:10px 12px;border-bottom:1px solid #e3ebe7}
  .ann-bar b{margin-right:6px}
  .ann-bar button{border:1px solid #dfe8e2;background:#fff;border-radius:8px;padding:6px 10px;cursor:pointer;font:inherit;font-weight:600;color:#17251d}
  .ann-bar button[aria-pressed="true"]{background:#e3f2e9;border-color:#1f7a4d;color:#1f7a4d}
  .ann-bar .sp{flex:1}
  .ann-bar .pri{background:#1f7a4d;border-color:#1f7a4d;color:#fff}
  .ann-wrap{overflow:auto;padding:10px;background:#f2f5f3;display:flex;justify-content:center}
  .ann canvas{max-width:100%;max-height:68vh;touch-action:none;cursor:crosshair;box-shadow:0 1px 4px rgba(0,0,0,.2);background:#fff}
  .ann-bar button[hidden]{display:none}
  .ann-bar select{border:1px solid #dfe8e2;background:#fff;border-radius:8px;padding:6px 8px;font:inherit;font-weight:600;color:#17251d}
  .ann-hint{font-size:12px;color:#5b6d62;padding:8px 12px;border-top:1px solid #e3ebe7}`;
  document.head.appendChild(s);
}

function loadImage(file){
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error('Gambar tidak bisa dibuka.')); };
    img.src = url;
  });
}

function arrow(ctx, x1, y1, x2, y2, w){
  const a = Math.atan2(y2 - y1, x2 - x1), h = w * 4.5;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2 - Math.cos(a) * h * .6, y2 - Math.sin(a) * h * .6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - h * Math.cos(a - .45), y2 - h * Math.sin(a - .45));
  ctx.lineTo(x2 - h * Math.cos(a + .45), y2 - h * Math.sin(a + .45));
  ctx.closePath(); ctx.fill();
}
function pixelate(ctx, src, x, y, w, h, cell){
  if(w < 2 || h < 2) return;
  const t = document.createElement('canvas');
  t.width = Math.max(1, Math.round(w / cell)); t.height = Math.max(1, Math.round(h / cell));
  const tx = t.getContext('2d');
  tx.drawImage(src, x, y, w, h, 0, 0, t.width, t.height);
  ctx.save(); ctx.imageSmoothingEnabled = false; ctx.drawImage(t, 0, 0, t.width, t.height, x, y, w, h); ctx.restore();
}

/** Kotak fokus dari tarikan {x1,y1,x2,y2} (piksel kanvas W×H) -> {x,y,w,h} pecahan 4 desimal, sisi minimal 15% lebar, di dalam gambar. */
export function clampFocus(r, W, H){
  const m = MIN_FOCUS * W, f = (v) => Math.round(v * 1e4) / 1e4;
  const grow = (a, b, lim) => {
    a = Math.max(0, Math.min(lim, a)); b = Math.max(0, Math.min(lim, b));
    if(b - a >= m) return [a, b];
    const h = Math.min(m, lim) / 2, c = (a + b) / 2;
    let s = c - h, e = c + h;
    if(s < 0){ e -= s; s = 0; }
    if(e > lim){ s -= e - lim; e = lim; }
    return [Math.max(0, s), e];
  };
  const [x1, x2] = grow(Math.min(r.x1, r.x2), Math.max(r.x1, r.x2), W), [y1, y2] = grow(Math.min(r.y1, r.y2), Math.max(r.y1, r.y2), H);
  return { x: f(x1 / W), y: f(y1 / H), w: f((x2 - x1) / W), h: f((y2 - y1) / H) };
}

function editor(img, { focusOnly = false, focus = null } = {}){
  css();
  const scale = Math.min(1, MAX_W / img.naturalWidth), W = Math.round(img.naturalWidth * scale), H = Math.round(img.naturalHeight * scale);
  const base = document.createElement('canvas'); base.width = W; base.height = H;
  base.getContext('2d').drawImage(img, 0, 0, W, H);
  const lw = Math.max(3, Math.round(W / 220)), cell = Math.max(8, Math.round(W / 60));

  return new Promise((resolve) => {
    const bg = document.createElement('div');
    bg.className = 'ann-bg';
    const tools = focusOnly ? '' : `
        <button type="button" data-tool="rect" aria-pressed="true">▭ Kotak</button>
        <button type="button" data-tool="hl" aria-pressed="false">▢ Sorot</button>
        <button type="button" data-tool="arrow" aria-pressed="false">➜ Panah</button>
        <button type="button" data-tool="num" aria-pressed="false">① Nomor</button>
        <button type="button" data-tool="blur" aria-pressed="false">▦ Sensor</button>
        <button type="button" data-tool="focus" aria-pressed="false">◎ Fokus</button>
        <select data-size aria-label="Ukuran coretan">${SIZES.map(([l, k]) => `<option value="${k}">${l}</option>`).join('')}</select>
        <button type="button" data-act="undo">↶ Urungkan</button>`;
    bg.innerHTML = `<div class="ann" role="dialog" aria-modal="true" aria-label="${focusOnly ? 'Atur fokus' : 'Tandai screenshot'}">
      <div class="ann-bar"><b>${focusOnly ? 'Atur fokus' : 'Tandai screenshot'}</b>${tools}
        <button type="button" data-act="unfocus" hidden>Hapus fokus</button>
        <span class="sp"></span>
        ${focusOnly ? '<button type="button" data-act="cancel">Batal</button><button type="button" class="pri" data-act="done">Simpan fokus</button>'
          : '<button type="button" data-act="skip">Pakai tanpa anotasi</button><button type="button" class="pri" data-act="done">Selesai</button>'}
      </div>
      <div class="ann-wrap"><canvas width="${W}" height="${H}"></canvas></div>
      <div class="ann-hint">${focusOnly ? '' : '<span>Tarik untuk membuat kotak, sorot, panah, atau sensor; klik untuk nomor langkah. Sensor dipakai untuk menutup nama, nomor rekening, saldo, atau data pribadi lain.</span> '}<span>Fokus: tarik kotak di bagian penting. Bagian ini yang tampil diperbesar di tutorial; gambar utuh tetap bisa dilihat.</span></div>
    </div>`;
    document.body.appendChild(bg);
    const cv = bg.querySelector('canvas'), ctx = cv.getContext('2d'), ops = [], unBtn = bg.querySelector('[data-act="unfocus"]');
    let tool = focusOnly ? 'focus' : 'rect', drag = null;
    const sizeSel = bg.querySelector('[data-size]');
    let size = 1;
    try{ const v = +localStorage.getItem(SIZE_KEY); if(SIZES.some(([, k]) => k === v)) size = v; }catch(_){}
    if(sizeSel){ sizeSel.value = String(size); sizeSel.onchange = () => { size = +sizeSel.value; try{ localStorage.setItem(SIZE_KEY, String(size)); }catch(_){} }; }
    // fokus disimpan terpisah dari coretan: satu kotak (piksel kanvas), tidak ikut digambar ke hasil
    let fz = focus ? { x1: focus.x * W, y1: focus.y * H, x2: (focus.x + focus.w) * W, y2: (focus.y + focus.h) * H } : null;
    const syncUn = () => { unBtn.hidden = !fz; };
    syncUn();

    function draw(extra, overlay = true){
      ctx.drawImage(base, 0, 0);
      let n = 0;
      for(const o of extra && extra.t !== 'focus' ? [...ops, extra] : ops){
        const L = lw * (o.k || 1), C = cell * (o.k || 1);
        ctx.strokeStyle = RED; ctx.fillStyle = RED; ctx.lineWidth = L; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        const x = Math.min(o.x1, o.x2), y = Math.min(o.y1, o.y2), w = Math.abs(o.x2 - o.x1), h = Math.abs(o.y2 - o.y1);
        if(o.t === 'rect'){ ctx.beginPath(); if(ctx.roundRect) ctx.roundRect(x, y, w, h, L * 2); else ctx.rect(x, y, w, h); ctx.stroke(); }
        else if(o.t === 'hl'){
          ctx.strokeStyle = GREEN; ctx.fillStyle = GREEN_FILL;
          ctx.beginPath(); if(ctx.roundRect) ctx.roundRect(x, y, w, h, Math.min(L * 4, w / 2, h / 2)); else ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke();
        }
        else if(o.t === 'arrow') arrow(ctx, o.x1, o.y1, o.x2, o.y2, L);
        else if(o.t === 'blur') pixelate(ctx, cv, x, y, w, h, C);
        else if(o.t === 'num'){
          n++; const r = L * 5.5;
          ctx.beginPath(); ctx.arc(o.x1, o.y1, r, 0, Math.PI * 2); ctx.fill();
          ctx.lineWidth = Math.max(2, L / 2); ctx.strokeStyle = '#fff'; ctx.stroke();
          ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.round(r * 1.15)}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(n), o.x1, o.y1 + r * .05);
        }
      }
      const f = extra && extra.t === 'focus' ? extra : fz;
      if(overlay && f){
        const x = Math.min(f.x1, f.x2), y = Math.min(f.y1, f.y2), w = Math.abs(f.x2 - f.x1), h = Math.abs(f.y2 - f.y1);
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.rect(x, y, w, h); ctx.fill('evenodd');
        ctx.lineWidth = Math.max(2, lw / 1.5); ctx.setLineDash([lw * 3, lw * 2]);
        ctx.strokeStyle = '#fff'; ctx.strokeRect(x, y, w, h);
        ctx.lineDashOffset = lw * 2.5; ctx.strokeStyle = '#17251d'; ctx.strokeRect(x, y, w, h);
        ctx.restore();
      }
    }
    draw();
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
    cv.addEventListener('pointerdown', (e) => {
      const [x, y] = pos(e);
      if(tool === 'num'){ ops.push({ t: 'num', x1: x, y1: y, k: size }); draw(); return; }
      drag = { t: tool, x1: x, y1: y, x2: x, y2: y, k: size }; cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', (e) => { if(!drag) return; [drag.x2, drag.y2] = pos(e); draw(drag); });
    const end = () => {
      if(!drag) return;
      if(Math.hypot(drag.x2 - drag.x1, drag.y2 - drag.y1) > 6){
        if(drag.t === 'focus'){ const c = clampFocus(drag, W, H); fz = { x1: c.x * W, y1: c.y * H, x2: (c.x + c.w) * W, y2: (c.y + c.h) * H }; syncUn(); }
        else ops.push(drag);
      }
      drag = null; draw();
    };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);

    const getFocus = () => fz ? clampFocus(fz, W, H) : null;
    const close = (v) => { bg.remove(); document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = (e) => {
      if(e.key === 'Escape') close(focusOnly ? undefined : { ops: [], focus: null, cancel: true });
      if(!focusOnly && (e.ctrlKey || e.metaKey) && e.key === 'z'){ ops.pop(); draw(); }
    };
    document.addEventListener('keydown', onKey);
    bg.querySelector('.ann-bar').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if(!b) return;
      if(b.dataset.tool){ tool = b.dataset.tool; bg.querySelectorAll('[data-tool]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); return; }
      if(b.dataset.act === 'undo'){ ops.pop(); draw(); return; }
      if(b.dataset.act === 'unfocus'){ fz = null; syncUn(); draw(); return; }
      if(b.dataset.act === 'cancel') return close(undefined);
      if(focusOnly && b.dataset.act === 'done') return close(getFocus());
      if(b.dataset.act === 'skip') return close({ ops: [], focus: getFocus() });
      if(b.dataset.act === 'done'){
        if(!ops.length) return close({ ops: [], focus: getFocus() });
        draw(null, false);
        cv.toBlob((blob) => close({ ops, blob, focus: getFocus() }), 'image/png');
      }
    });
  });
}

function loadUrl(src){
  return new Promise((ok, no) => { const img = new Image(); img.onload = () => ok(img); img.onerror = () => no(new Error('Gambar tidak bisa dibuka.')); img.src = src; });
}

/** Buka editor. Hasil: { file, focus } — file PNG baru bila ada coretan, selain itu file asli. Escape = file asli tanpa fokus. Ditolak (reject) hanya bila gambar rusak. */
export async function annotate(file){
  if(!file || !/^image\//.test(file.type)) return { file, focus: null };
  const r = await editor(await loadImage(file));
  const out = r.blob ? new File([r.blob], (file.name || 'gambar').replace(/\.[^.]+$/, '') + '-anotasi.png', { type: 'image/png' }) : file;
  return { file: out, focus: r.focus };
}

/** Editor fokus saja untuk gambar yang sudah ada (URL). Hasil: objek fokus, null (fokus dihapus), atau undefined (dibatalkan). */
export async function pickFocus(src, focus){
  return editor(await loadUrl(src), { focusOnly: true, focus });
}
