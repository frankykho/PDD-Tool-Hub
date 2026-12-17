// Membuat PDF detail produk (reksa dana & obligasi) dari halaman Fund Insight / Bond Insight, sama seperti tombol Export PDF.
// Dijalankan terjadwal oleh GitHub Actions (.github/workflows/pdf.yml). Hasil: out/fund-<kode>.pdf, out/bond-<kode>.pdf, out/keep.txt
// Wajib env FUND_URL dan BOND_URL (alamat Fund Insight & Bond Insight; di workflow diambil dari profil). FUND_ADMIN_KEY = ADMIN_KEY Fund Insight (data ringkas /api/rt).
import { chromium } from 'playwright';
import fs from 'fs';

const FUND = (process.env.FUND_URL || '').replace(/\/+$/, '');
const BOND = (process.env.BOND_URL || '').replace(/\/+$/, '');
if (!FUND || !BOND) { console.error('FUND_URL dan BOND_URL wajib diisi (alamat Fund Insight & Bond Insight).'); process.exit(1); }
fs.mkdirSync('out', { recursive: true });

// "fetch failed" saja tidak menjelaskan apa-apa: sertakan alamat dan sebab jaringannya (mis. ENOTFOUND = alamat tidak ada)
const getJson = async (url) => {
  let r; try { r = await fetch(url); } catch (e) { const c = e.cause || {}; throw new Error(`${url} -> ${e.message}${c.code || c.message ? ` (${c.code || c.message})` : ''}`); }
  if (!r.ok) throw new Error(url + ' -> HTTP ' + r.status); return r.json();
};
console.log(`Fund Insight: ${FUND}\nBond Insight: ${BOND}`);
const browser = await chromium.launch();
const keep = [], result = {};

/** kind: awalan nama file. ids: kode produk. open: halaman yang punya fungsi pembuat PDF. ready: tanda data halaman sudah termuat. fn: nama fungsi itu (dipanggil fn([id])). */
async function make(kind, ids, open, ready, fn = 'pdf') {
  let ok = 0; const fail = [];
  const page = await browser.newPage();
  try {
    await page.goto(open, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(ready, null, { timeout: 60000 });
    await page.evaluate(() => { window.print = () => { }; });          // pdf() halaman memanggil window.print(); di sini cukup susunan halamannya
    for (const id of ids) {
      try {
        const pages = await page.evaluate(async ([id, fn]) => { document.getElementById('pdfout').innerHTML = ''; await window[fn]([id]); await document.fonts.ready; return document.querySelectorAll('#pdfout .pg-a4').length; }, [id, fn]);
        if (!pages) { fail.push(id + ' (belum ada data)'); continue; }
        await page.pdf({ path: `out/${kind}-${id}.pdf`, preferCSSPageSize: true, printBackground: true });
        ok++;
      } catch (e) { fail.push(id + ' (' + String(e.message || e).split('\n')[0] + ')'); }
    }
  } finally { await page.close(); }
  result[kind] = { total: ids.length, ok, fail };
  console.log(`${kind}: ${ok} dari ${ids.length} PDF dibuat` + (fail.length ? `\n  dilewati: ${fail.join(', ')}` : ''));
}

// Data pasar ringkas untuk halaman nasabah & PDF (rating, naik-turun harga, median sejenis): dihitung halaman Fund Insight dari data
// pasar lengkap (khusus internal, dibuka dengan ADMIN_KEY) lalu disimpan ke /api/rt. Dijalankan sebelum PDF supaya PDF memakai hasil terbaru.
async function slim(id) {
  const key = process.env.FUND_ADMIN_KEY || '';
  if (!key) { console.log('data ringkas: dilewati - secret FUND_ADMIN_KEY belum diisi (isi = ADMIN_KEY Fund Insight). Halaman nasabah tetap memakai data lama.'); return null; }
  const page = await browser.newPage();
  try {
    await page.goto(`${FUND}/p/${id}`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => typeof funds !== 'undefined' && funds.length > 0 && typeof slimMake === 'function', null, { timeout: 60000 });
    const r = await page.evaluate((k) => slimMake(k), key);
    console.log(`data ringkas: ${r.funds} produk, ${r.rated} berating 1 th, ${r.kb} KB, data pasar per ${r.at}`);
    return true;
  } catch (e) { console.log('data ringkas: GAGAL - ' + String(e.message || e).split('\n')[0]); return false; }
  finally { await page.close(); }
}

let listed = 0, slimOk = null;   // null = dilewati (secret belum diisi), false = gagal
try {
  const ids = (await getJson(FUND + '/api/funds')).funds.map((f) => String(f.pid)).filter((p) => /^\d+$/.test(p));
  ids.forEach((id) => keep.push(`fund-${id}.pdf`)); listed++;
  slimOk = await slim(ids[0]);
  await make('fund', ids, `${FUND}/p/${ids[0]}`, () => typeof funds !== 'undefined' && funds.length > 0 && typeof pdf === 'function');
} catch (e) { console.log('fund: GAGAL - ' + (e.message || e)); result.fund = { ok: 0 }; }
// Fund Evaluator: satu PDF per jenis (produk kita, peringkat seluruh pasar dari data ringkas). Gagal di sini tidak menggagalkan job.
const EV_SLUGS = ['pasar-uang', 'pendapatan-tetap', 'campuran', 'saham', 'indeks'];
try { await make('eval', EV_SLUGS, `${FUND}/e/saham`, () => typeof RT !== 'undefined' && RT && RT.ev && typeof evalPdf === 'function', 'evalPdf'); }
catch (e) { console.log('eval: GAGAL - ' + (e.message || e)); }
// PDF jenis yang kini tanpa produk kita dihapus dari rilis (peringkat lama tidak boleh tetap dibagikan); gagal karena hal lain: PDF lama dipertahankan
EV_SLUGS.filter((s) => !result.eval || !result.eval.fail.includes(s + ' (belum ada data)')).forEach((s) => keep.push(`eval-${s}.pdf`));
try {
  const ids = (await getJson(BOND + '/data/bonds.json')).bonds.map((b) => String(b.code)).filter((c) => /^[A-Za-z0-9_-]{2,40}$/.test(c));
  ids.forEach((id) => keep.push(`bond-${id}.pdf`)); listed++;
  await make('bond', ids, `${BOND}/share`, () => typeof bonds !== 'undefined' && bonds.length > 0 && typeof pdf === 'function');
} catch (e) { console.log('bond: GAGAL - ' + (e.message || e)); result.bond = { ok: 0 }; }
await browser.close();

// keep.txt = daftar produk yang masih ada; PDF di luar daftar ini dihapus dari rilis. Hanya ditulis kalau KEDUA daftar terbaca,
// supaya gangguan sesaat di salah satu situs tidak menghapus PDF yang masih dipakai link di email.
if (listed === 2) fs.writeFileSync('out/keep.txt', keep.join('\n') + '\n');
fs.writeFileSync('status.txt', `${new Date().toISOString()} fund ${result.fund.ok} bond ${result.bond.ok}\n`);
if (!result.fund.ok || !result.bond.ok) { console.log('Ada bagian yang tidak menghasilkan PDF sama sekali. PDF lama tetap dipakai.'); process.exit(1); }
if (slimOk === false) { console.log('PDF selesai, tetapi data ringkas halaman nasabah tidak diperbarui (lihat "data ringkas" di atas).'); process.exit(1); }
