# Fund Evaluator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menu Evaluator di Fund Insight yang me-ranking reksa dana per kategori dari return 6 periode (skor = jumlah peringkat), dengan link nasabah per kategori dan PDF harian.

**Architecture:** Semua hitungan di halaman (pola rating bintang): fungsi murni baru di blok `<!--EVAL--><script>` dalam string `HTML` di `worker.js`. Internal menghitung dari data pasar lengkap (`MKT`); `slimOf` menyimpan peringkat produk KISI ke data ringkas (`rt.ev`) yang dibaca halaman nasabah `/e/<slug>` dan job PDF.

**Tech Stack:** Cloudflare Worker (satu file `worker.js`, halaman = string JSON di baris `const HTML = "…";`), D1, Node 22 untuk `test.mjs`, Playwright di `jobs/pdf-generator`.

**Spec:** `docs/superpowers/specs/2026-12-17-fund-evaluator-design.md`

## Global Constraints

- Halaman ada di **satu baris** `const HTML = "…";` (baris 109 `apps/fund-insight/worker.js`), berupa string JSON. Untuk mengedit: decode ke file sementara, edit, encode lagi:
  - decode: `node -e "const fs=require('fs');const L=fs.readFileSync('apps/fund-insight/worker.js','utf8').split('\n');const i=L.findIndex(x=>x.startsWith('const HTML = '));fs.writeFileSync(process.argv[1],JSON.parse(L[i].slice(13,-1)))" <scratch>/page.html`
  - encode: `node -e "const fs=require('fs');const f='apps/fund-insight/worker.js',L=fs.readFileSync(f,'utf8').split('\n');const i=L.findIndex(x=>x.startsWith('const HTML = '));L[i]='const HTML = '+JSON.stringify(fs.readFileSync(process.argv[1],'utf8'))+';';fs.writeFileSync(f,L.join('\n'))" <scratch>/page.html`
  - Edit kecil boleh langsung di string ter-escape (`\"`, `\n`) bila lebih mudah.
- Periode tetap: `EV_P=["m1","m3","m6","y1","y2","y3"]`, label `1B 3B 6B 1T 2T 3T`.
- Kategori = `TYPES` (Pasar Uang, Pendapatan Tetap, Campuran, Saham, Indeks), dipetakan dari sumber lewat `RATED[L.types[r[3]]]`.
- Slug: `{"pasar-uang":"Pasar Uang","pendapatan-tetap":"Pendapatan Tetap","campuran":"Campuran","saham":"Saham","indeks":"Indeks"}` (sama di worker & halaman; di halaman ditulis persis `const EV_SLUG=` + `JSON.stringify` objek itu, tanpa spasi, supaya tes bisa mencocokkan).
- Syarat masuk: 6 return ada; `r[1] >= MIN_AUM` (miliar, = 10); NAB `r[7]` paling telat `KC.maxLag` (4) hari dari NAB terbaru pasar.
- Kolom `L.f[pid]`: `[0]` NAB, `[1]` AUM miliar, `[3]` jenis, `[4]` 6B, `[5]` 1T, `[6]` 3T, `[7]` tanggal NAB, `[8]` 1B, `[9]` 3B.
- Label tren (persis): panjang `▲ Peringkat periode pendek lebih baik dari periode panjang` / `▼ Peringkat periode pendek lebih rendah dari periode panjang` / `Peringkat merata di semua periode`; singkat `▲ Pendek lebih baik` / `▼ Pendek lebih rendah` / `Merata`. Tanpa kalimat soal manajer/strategi.
- Disclaimer nasabah & PDF: pakai `DISC_RISK`, `DISC_EDU`, `DISC_OJK` yang sudah ada.
- Dana kelolaan tampil dengan `short(aum_rupiah)` yang sudah ada.
- Halaman nasabah & PDF hanya bahasa Indonesia; teks internal baru masuk `apps/fund-insight/i18n.js`.
- Tidak ada tabel D1 baru. Tes: `node apps/fund-insight/test.mjs` harus berakhir `semua cek lolos`.

## Review Focus

1. Kategori tanpa satu pun produk yang lolos (mis. Indeks) → internal & nasabah tampil pesan kosong, bukan error/tabel rusak. (Task 4, 5: cek manual; Task 1: `evOf` tetap memberi `{n:0, rows:[]}`.)
2. Data ringkas lama tanpa `rt.ev` (sebelum job jalan lagi) → halaman nasabah menampilkan "Data peringkat belum tersedia", tidak blank. (Task 5)
3. Snapshot ±24 bulan tidak ada/kurang → `evD2` null → semua daftar kosong; harus terlihat sebagai pesan, dan terdeteksi di Task 0. (Task 1 tes `evD2` null)
4. Return sama persis → peringkat sama (1,2,2,4) dan skor tetap konsisten. (Task 1 tes)
5. `/e/<slug>` tak dikenal atau huruf besar → 404, bukan halaman kosong. (Task 3 tes)

---

### Task 0: Cek data snapshot 24 bulan (sebelum menulis kode)

- [ ] **Step 1: Hitung isi snapshot di D1 produksi (baca saja)**

Run: `npx wrangler d1 execute insight-db --remote --command "SELECT d, length(v) AS bytes FROM mktsnap WHERE d<>'latest' ORDER BY d LIMIT 6"`
Expected: tanggal tertua ≤ 2024-12-31 dan `bytes` setara snapshot lain (ratusan KB), artinya NAB seluruh pasar ada.

- [ ] **Step 2: Bila kurang,** hentikan dan laporkan ke user (perlu backfill `/admin/backfill`) sebelum lanjut.

### Task 1: Fungsi inti Evaluator (murni)

**Files:**
- Modify: `apps/fund-insight/worker.js` (string `HTML`: blok baru `<!--EVAL-->\n<script>…</script>` tepat sebelum `<!--/M-->`)
- Test: `apps/fund-insight/test.mjs` (blok baru setelah blok `slimOf`)

**Interfaces:**
- Produces (global halaman):
  - `EV_P` (array di atas), `EV_SLUG` (objek slug → jenis).
  - `evD2(m) -> string|null`: tanggal snapshot (bukan `latest`) terdekat dengan (NAB terbaru pasar − 2 tahun), maksimal selisih 20 hari; null bila tak ada.
  - `evRet2y(m, pid, d2) -> number|null`: `(m.latest.f[pid][0] / m[d2][pid][0] - 1) * 100`; null bila NAB lama tidak ada/≤0.
  - `evScore(r, n) -> {s, tr}`: `s` = jumlah 6 peringkat; `tr` = 1 / -1 / 0 dari `d = (rata2(r[3..5]) - rata2(r[0..2])) / n`, `d >= .25` → 1, `d <= -.25` → -1.
  - `evRank(list) -> rows`: `list` = `[{id, ret:{m1..y3}, ...}]`; tiap periode urut return turun, peringkat kompetisi (return sama = peringkat sama); kembalikan salinan `{...x, r:[6], s, tr}` urut `s` naik, seri → `r[5]` lalu `r[4]` naik.
  - `evQ(rank, n) -> 1|2|3|4`: `rank/n` ≤ .25 → 1, ≤ .5 → 2, ≤ .75 → 3, sisanya 4.
  - `evOf(m) -> {at, d2, t:{[jenis]:{n, rows}}}`: semua `TYPES` selalu ada (boleh `n:0`); row = `{id, aum (rupiah), ret, r, s, tr}`. Memo per `m.latest`. Penanda akhir blok fungsi murni: komentar `// EV:end`.
- Consumes: `RATED`, `TYPES`, `MIN_AUM`, `KC.maxLag`, `ok`.

- [ ] **Step 1: Tulis tes gagal** di `test.mjs`: `const E = new Function("const ok=v=>v!=null&&isFinite(v);const KC={maxLag:4};const MIN_AUM=10;const TYPES=[\"Pasar Uang\",\"Pendapatan Tetap\",\"Campuran\",\"Saham\",\"Indeks\"];" + grab("const RATED=", "const starTxt") + grab("const EV_P=", "// EV:end") + ";return {evD2,evRet2y,evScore,evRank,evQ,evOf,EV_SLUG};")();` lalu:

```js
const mk = (id, a) => ({ id, ret: { m1: a[0], m3: a[1], m6: a[2], y1: a[3], y2: a[4], y3: a[5] } });
let rk = E.evRank([mk("a", [5,5,5,5,5,5]), mk("b", [3,3,3,3,3,3]), mk("c", [3,1,1,1,1,1]), mk("d", [1,4,4,4,4,4])]);
assert.deepEqual(rk.map((x) => x.id), ["a", "b", "d", "c"]);
assert.deepEqual(rk.find((x) => x.id === "b").r, [2,3,3,3,3,3], "return sama -> peringkat sama");
assert.deepEqual(rk.find((x) => x.id === "c").r, [2,4,4,4,4,4]);
assert.equal(rk[0].s, 6);
rk = E.evRank([mk("y", [2,1,1,1,1,8]), mk("x", [1,1,1,1,1,9])]);           // skor sama 7 -> 3T lebih baik di atas
assert.deepEqual(rk.map((x) => [x.id, x.s]), [["x", 7], ["y", 7]]);
assert.equal(E.evScore([1,1,1,9,9,9], 20).tr, 1);
assert.equal(E.evScore([9,9,9,1,1,1], 20).tr, -1);
assert.equal(E.evScore([5,5,5,8,8,8], 20).tr, 0);                         // d = .15
assert.equal(E.evScore([1,1,1,6,6,6], 20).tr, 1);                         // d = .25 tepat
assert.deepEqual([1, 5, 6, 10, 11, 15, 16, 20].map((k) => E.evQ(k, 20)), [1,1,2,2,3,3,4,4]);
assert.deepEqual(Object.values(E.EV_SLUG), ["Pasar Uang","Pendapatan Tetap","Campuran","Saham","Indeks"]);
```

Tambah pasar sintetis kecil `mm` (types `["Saham","Pasar Uang"]`, snapshot `2024-12-31` dan `latest` NAB tgl `2026-12-16`): produk lolos; produk tanpa `[6]` (3T); produk `[1]=9` (AUM < 10); produk `[7]="2026-12-10"` (telat 6 hari); produk tanpa NAB di `2024-12-31`. Assert: `E.evD2(mm) === "2024-12-31"`; `E.evRet2y(mm, "p1", "2024-12-31")` = nilai yang dihitung tangan; `evOf(mm).t.Saham.rows` hanya berisi produk lolos; `evOf(mm).t.Indeks` = `{n:0, rows:[]}`; `E.evD2({latest:mm.latest})` → `null` dan `evOf` saat itu semua `n:0`.

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `node apps/fund-insight/test.mjs`
Expected: gagal di `potongan kode const EV_P=`.

- [ ] **Step 3: Implementasikan blok `<!--EVAL-->`** dengan fungsi di Interfaces.

- [ ] **Step 4: Jalankan tes**

Run: `node apps/fund-insight/test.mjs`
Expected: `semua cek lolos`.

- [ ] **Step 5: Commit** — `git commit -m "Fund Evaluator: fungsi peringkat 6 periode (return 2 th dari snapshot)"`

### Task 2: Peringkat produk KISI di data ringkas

**Files:**
- Modify: `apps/fund-insight/worker.js` (`function slimOf(m,rf,own)` di string `HTML`)
- Test: `apps/fund-insight/test.mjs` (blok `slimOf` yang ada)

**Interfaces:**
- Consumes: `evOf(m)` (Task 1).
- Produces: `slimOf(...).rt.ev = {at, t:{[jenis]:{n, f:{[pid]:[6 peringkat]}}}}` hanya pid di `own` yang lolos. `evOwn(type) -> {at, n, rows:[{id, r, s, tr, aum}]}` urut `s` (di blok EVAL, di luar `// EV:end`): sumber `RT.ev` bila `NASV`, selain itu `evOf(MKT)` disaring ke `funds`; `aum = MKT.latest.f[id][1]*1e9`. Null bila tak ada data.

- [ ] **Step 1: Tes gagal**: tambah `grab("const EV_P=", "// EV:end")` + konstanta (`MIN_AUM`, `TYPES`, `KC.maxLag`) ke `new Function` blok `slimOf`, lalu:

```js
const EVf = F.evOf(m);
for (const t of Object.keys(s.rt.ev.t)) {
  assert.equal(s.rt.ev.t[t].n, EVf.t[t].n, "n tetap jumlah pasar");
  for (const [id, r] of Object.entries(s.rt.ev.t[t].f)) { assert.ok(own.includes(id)); assert.deepEqual(r, EVf.t[t].rows.find((x) => x.id === id).r); }
}
```

(pasar sintetis yang ada perlu `[6]`, `[8]`, `[9]` dan snapshot ±2 tahun agar ada produk lolos; tambahkan ke generator data.)

- [ ] **Step 2: Jalankan, pastikan gagal** — `node apps/fund-insight/test.mjs`, Expected: `s.rt.ev` undefined.
- [ ] **Step 3: Implementasikan** `rt.ev` di `slimOf` dan `evOwn` di blok EVAL.
- [ ] **Step 4: Jalankan tes** — Expected: `semua cek lolos` (termasuk tes `rtValid` lama: data ringkas tanpa `ev` tetap sah).
- [ ] **Step 5: Commit** — `git commit -m "Fund Evaluator: peringkat produk KISI di data ringkas nasabah"`

### Task 3: Rute nasabah `/e/<slug>` dan `/pdf/eval-<slug>`

**Files:**
- Modify: `apps/fund-insight/worker.js` (router, dekat `/profil`; `export const EV_SLUG` di level modul; `NASV` di string `HTML`)
- Test: `apps/fund-insight/test.mjs` (dekat tes `/profil`)

**Interfaces:**
- Produces: `GET /e/<slug>` → `html('window.NAS_VIEW="eval";window.EV_TYPE=<JSON jenis>;', true)`; slug harus kunci persis `EV_SLUG`, selain itu 404. `GET /pdf/eval-<slug>` → `pdfFile(env, "eval-<slug>.pdf", origin + "/e/<slug>")`. Halaman: `NASV` = `"eval"` bila `window.NAS_VIEW==="eval"&&window.EV_TYPE`.

- [ ] **Step 1: Tes gagal**

```js
r = await call("/e/saham");
assert.equal(r.status, 200);
const ep = await r.text();
assert.match(ep, /window\.NAS_VIEW="eval";window\.EV_TYPE="Saham";/);
for (const bad of ["/e/xyz", "/e/Saham", "/e/", "/e/saham/x"]) assert.equal((await call(bad)).status, 404, bad);
r = await call("/pdf/eval-saham");
assert.equal(r.status, 302);
assert.equal(r.headers.get("location"), O + "/e/saham", "tanpa rilis PDF: ke halaman nasabah");
assert.equal((await call("/pdf/eval-xyz")).status, 404);
const { EV_SLUG } = await import("./worker.js");
assert.deepEqual(Object.keys(EV_SLUG), ["pasar-uang", "pendapatan-tetap", "campuran", "saham", "indeks"]);
assert.ok(page.includes("const EV_SLUG=" + JSON.stringify(EV_SLUG)), "slug worker = slug halaman");
```

- [ ] **Step 2: Jalankan, pastikan gagal.**
- [ ] **Step 3: Implementasikan** rute + `NASV`.
- [ ] **Step 4: Jalankan tes** — Expected: `semua cek lolos`.
- [ ] **Step 5: Commit** — `git commit -m "Fund Evaluator: link nasabah per kategori dan rute PDF"`

### Task 4: Menu Evaluator internal

**Files:**
- Modify: `apps/fund-insight/worker.js` (string `HTML`: tombol nav, `<section id="eval" class="view">`, render di blok EVAL, satu baris grup di tabel Rumus, CSS sel kuartil)
- Modify: `apps/fund-insight/i18n.js`

**Interfaces:**
- Consumes: `evOf(MKT)`, `evQ`, `mById`, `byId`, `short`, `view`, `EV_SLUG`.
- Produces: `evView()` (render sesuai mode; dipanggil saat `view("eval")` dan di akhir `loadMkt()` bila `curView==="eval"`).

- [ ] **Step 1: Tambah** `<button data-v="eval">Evaluator</button>` tepat setelah `<button data-v="screen">Screener</button>` di `#tabs` (baris nav atas saja).
- [ ] **Step 2: Section** berisi: `<select id="evT">` dari `TYPES`, checkbox `#evKisi` "Hanya produk KISI" (pakai `BRN`), keterangan `"${n} reksa dana berumur ≥ 3 tahun · data per ${fmtD(...)}"`, tombol "Salin link nasabah" (salin `location.origin+"/e/"+slug`, `toast`) dan "Unduh PDF" (`evalPdf([slug])`, Task 6).
- [ ] **Step 3: Tabel**: kolom `#, Reksa dana (+ tag KISI), MI, Dana kelolaan, 1B, 3B, 6B, 1T, 2T, 3T, Total skor, Tren`; sel periode diberi kelas `evq1..evq4` (hijau tua, hijau muda, kuning, merah muda); baris KISI berlatar hijau muda; nama KISI `data-detail="<id>"`, lainnya `data-px="<id>"` (handler yang ada). Kosong: "Belum ada reksa dana di kategori ini yang berumur 3 tahun." Data pasar belum termuat: "Memuat data seluruh pasar…".
- [ ] **Step 4: Rumus**: grup `Fund Evaluator` dengan baris: cara hitung peringkat & skor, syarat masuk (≥ 3 th, dana kelolaan ≥ Rp 10 M, NAB tidak telat > 4 hari), return 2 th dari snapshot akhir bulan terdekat, aturan tren (selisih ≥ ¼ daftar).
- [ ] **Step 5: i18n**: kunci baru untuk teks internal (Evaluator, label kontrol, header kolom, label tren singkat, pesan kosong, baris Rumus).

Run: `node scripts/i18n-check.mjs` dan `node apps/fund-insight/test.mjs`
Expected: tanpa `✗`, `semua cek lolos`.

- [ ] **Step 6: Coba manual**: `npx wrangler dev` di `apps/fund-insight` (atau worker produksi setelah deploy), buka `/?key=<ADMIN_KEY>`, menu Evaluator: ganti kategori, centang KISI, klik nama KISI dan non-KISI, salin link.
- [ ] **Step 7: Commit** — `git commit -m "Fund Evaluator: menu internal"`

### Task 5: Tampilan nasabah

**Files:**
- Modify: `apps/fund-insight/worker.js` (string `HTML`: render kartu di blok EVAL, `start()`, CSS kartu)

**Interfaces:**
- Consumes: `evOwn(EV_TYPE)` (Task 2), `NASV==="eval"` (Task 3), `short`, `DISC_*`.

- [ ] **Step 1:** Di `start()` setelah baris `if(NASV==="compare")…`: `if(NASV==="eval")view("eval");`. `evView()` di mode nasabah menyembunyikan kontrol internal dan menampilkan:
  - Judul `Peringkat Reksa Dana ${EV_TYPE}`; keterangan `Peringkat return di antara ${n} reksa dana ${jenis kecil} di pasar yang berumur ≥ 3 tahun. Data per ${tanggal}.`
  - Kartu per produk KISI: nama, `Dana kelolaan ${short(aum)}`, `Total skor ${s}`, label tren panjang, grid 6 peringkat (1B…3T).
  - `${DISC_RISK} ${DISC_EDU}` di bawah, tombol "Unduh PDF" → `/pdf/eval-<slug>`.
  - Kosong: "Belum ada produk di kategori ini yang berumur 3 tahun." · `RT.ev` tidak ada: "Data peringkat belum tersedia. Coba lagi nanti."
- [ ] **Step 2: Coba manual**: `/e/saham` tanpa login di lebar HP (375 px) dan desktop; `/e/indeks` (kemungkinan kosong).

Run: `node apps/fund-insight/test.mjs` — Expected: `semua cek lolos`.

- [ ] **Step 3: Commit** — `git commit -m "Fund Evaluator: halaman nasabah per kategori"`

### Task 6: PDF per kategori

**Files:**
- Modify: `apps/fund-insight/worker.js` (string `HTML`: `evalPdf` di blok EVAL)
- Modify: `jobs/pdf-generator/make-pdf.mjs`

**Interfaces:**
- Produces: `async evalPdf(slugs)` (array, pakai elemen pertama; sama bentuknya dengan `pdf(ids)`): isi `#pdfout` dengan `.pg-a4` (header gaya `top` di `pdf()` ditambah logo `brand/ikisi-color.png` sesuai spec, judul kategori, tanggal), tabel produk KISI (`Reksa dana, Dana kelolaan, 1B…3T, Skor, Tren` label singkat), paragraf "Cara membaca" (angka = peringkat tiap periode, 1 = return tertinggi; total skor = jumlah, makin kecil makin baik; ▲/▼ = perbandingan peringkat periode pendek dan panjang), footer `pfoot` dengan `DISC_RISK DISC_EDU DISC_OJK`; lalu `printNamed("Fund Evaluator - <jenis> - <tanggal>")`. Tidak ada data → `toast`, tanpa halaman.
- `make-pdf.mjs`: `make(kind, ids, open, ready, fn = 'pdf')` memanggil `await window[fn]([id])`; setelah PDF produk: `make('eval', slugs, \`${FUND}/e/saham\`, () => typeof RT !== 'undefined' && RT && RT.ev && typeof evalPdf === 'function', 'evalPdf')`, file `out/eval-<slug>.pdf`, nama file masuk `keep`. Kegagalan eval **tidak** mengubah exit code (hanya dicatat).

- [ ] **Step 1: Implementasikan `evalPdf`.** Halaman `/e/<slug>` hanya mengizinkan view `eval`; `evalPdf` tidak memanggil `view`.
- [ ] **Step 2: Ubah `make-pdf.mjs`.**
- [ ] **Step 3: Coba manual**: dari menu Evaluator klik "Unduh PDF" (Saham) → pratinjau cetak 1 halaman A4, logo/teks merek sama dengan PDF produk.

Run: `node --check jobs/pdf-generator/make-pdf.mjs && node apps/fund-insight/test.mjs`
Expected: tanpa error, `semua cek lolos`.

- [ ] **Step 4: Commit** — `git commit -m "Fund Evaluator: PDF per kategori di job harian"`

## Setelah semua task
- Deploy (`npm run deploy`) hanya atas izin user; lalu jalankan workflow "Buat PDF produk" sekali (`workflow_dispatch`) agar `rt.ev` dan `eval-*.pdf` terbentuk.
