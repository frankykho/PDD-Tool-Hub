# Tutorial: Fokus screenshot & Sorot hijau — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pengusul/admin bisa memilih bagian screenshot yang difokuskan (tampil langsung diperbesar di langkah tutorial, gambar utuh tetap lewat "Lihat utuh"), plus alat kotak Sorot hijau di editor anotasi.

**Architecture:** Posisi fokus disimpan sebagai field data langkah `focus:{x,y,w,h}` (pecahan 0–1), bukan file gambar baru. Editor anotasi (`site/annotate.js`) menghasilkan file + fokus; form usulan dan Admin meneruskan fokus ke Firestore; `site/index.html` menghitung posisi gambar dalam bingkai dengan fungsi murni dan memasangnya sebagai style.

**Tech Stack:** HTML + ES module tanpa build, Firebase Firestore (client), Cloudflare Worker static assets, tes Node 22 (`node:assert`).

**Spec:** `docs/superpowers/specs/2026-12-18-tutorial-fokus-screenshot-design.md`

## Global Constraints

- Data lama tanpa `focus` tampil persis seperti sekarang.
- `focus` = `{x, y, w, h}` pecahan 0–1 dari lebar/tinggi gambar, x,y pojok kiri atas, dibulatkan 4 desimal.
- Kotak fokus minimal 15% lebar gambar (sisi pendek pun ≥ 15% lebar gambar, dalam piksel), dijepit di dalam gambar.
- Sorot: warna `#16A34A`, tebal garis sama dengan Kotak merah (`lw`), radius `lw*4`, isian `rgba(22,163,74,.12)`.
- Thumb daftar tutorial, fitur Konten (carousel/story/WA), dan lightbox tetap pakai gambar utuh.
- `site/index.html` harus tetap mandiri (Export HTML Lengkap hanya menanam `icons.js`): fungsi fokus ditulis inline, tidak di-import.
- Tidak ada dependensi baru; Firestore rules tidak diubah.
- Tulisan baru yang tampil ke pengguna mendapat terjemahan Inggris di `apps/tutorial/i18n.js`.
- Kerja di branch `tutorial-fokus`; commit per task dengan baris `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Tes: `node apps/tutorial/test.mjs` → baris terakhir `semua cek lolos`; `node scripts/i18n-check.mjs` → tanpa `✗`.

## Review Focus

1. Gambar langkah belum termuat (`loading="lazy"`, `naturalWidth` 0) saat tata letak dihitung → posisi harus dihitung ulang setelah `load`, bukan menampilkan gambar kosong/raksasa.
2. Layar berubah ukuran / HP diputar → posisi fokus dihitung ulang (ResizeObserver pada `#media`).
3. Fokus yang hampir seluruh gambar atau angka rusak/legacy (`focus` string, NaN, di luar 0–1) → tampil utuh, tidak error.
4. Gambar langkah diganti atau dihapus di Admin → fokus lama tidak terbawa ke gambar baru.
5. Simpan langkah di Admin (`btn-save-slide`) atau setujui usulan tidak boleh membuang `focus` (kode sekarang membangun ulang objek langkah).

---

### Task 1: Editor anotasi — Sorot, Fokus, hasil file + fokus

**Files:**
- Modify: `apps/tutorial/site/annotate.js`
- Modify: `apps/tutorial/site/submit.html:336` (pemanggil, adaptasi bentuk hasil)
- Modify: `apps/tutorial/site/admin.html:620-625` (pemanggil `uploadImageToGithub`)
- Test: `apps/tutorial/test.mjs`

**Interfaces:**
- Produces: `export function clampFocus(r, W, H)` — `r` = `{x1,y1,x2,y2}` piksel kanvas (urutan titik bebas), hasil `{x,y,w,h}` pecahan 4 desimal, sisi minimal `0.15*W` piksel, dijepit ke `[0,W]×[0,H]`.
- Produces: `export async function annotate(file)` → `{ file, focus }` (`focus` = objek atau `null`). "Selesai" tanpa coretan → file asli + fokus; "Pakai tanpa anotasi" → file asli + fokus; Escape → file asli + `focus: null`. File non-gambar → `{ file, focus: null }`.
- Produces: `export async function pickFocus(src, focus)` — editor mode fokus saja untuk gambar yang sudah ada (URL). Hasil: objek fokus, `null` (fokus dihapus), atau `undefined` (dibatalkan).

- [ ] **Step 1: Write the failing test** (tambahkan di `test.mjs` sebelum `console.log("semua cek lolos")`)

```js
{
  const { clampFocus } = await import("./site/annotate.js");
  assert.deepEqual(clampFocus({ x1: 100, y1: 200, x2: 600, y2: 700 }, 1000, 2000), { x: 0.1, y: 0.1, w: 0.5, h: 0.25 });
  assert.deepEqual(clampFocus({ x1: 600, y1: 700, x2: 100, y2: 200 }, 1000, 2000), { x: 0.1, y: 0.1, w: 0.5, h: 0.25 }, "tarik terbalik");
  assert.deepEqual(clampFocus({ x1: 500, y1: 1000, x2: 520, y2: 1010 }, 1000, 2000), { x: 0.435, y: 0.465, w: 0.15, h: 0.075 }, "terlalu kecil -> 150px di sekitar tengah");
  assert.deepEqual(clampFocus({ x1: 0, y1: 0, x2: 30, y2: 30 }, 1000, 2000), { x: 0, y: 0, w: 0.15, h: 0.075 }, "di pojok, dijepit ke dalam gambar");
  assert.deepEqual(clampFocus({ x1: -50, y1: -50, x2: 1200, y2: 2500 }, 1000, 2000), { x: 0, y: 0, w: 1, h: 1 }, "keluar tepi");
}
```

- [ ] **Step 2: Run** `node apps/tutorial/test.mjs` — Expected: FAIL (`clampFocus` bukan fungsi / tidak diekspor).

- [ ] **Step 3: Implement** di `annotate.js`:
  - `clampFocus` sesuai Interfaces.
  - Tombol `data-tool="hl"` **"▢ Sorot"** setelah Kotak; digambar sesuai Global Constraints; masuk `ops` (ikut Urungkan).
  - Tombol `data-tool="focus"` **"◎ Fokus"** dan tombol `data-act="unfocus"` **"Hapus fokus"** (hanya tampak bila ada fokus). Fokus disimpan terpisah dari `ops` (satu kotak; tarikan baru mengganti), ditampilkan dengan area luar diredupkan + garis putus-putus, **tidak** ikut digambar saat `toBlob`.
  - Petunjuk `.ann-hint` ditambah: "Fokus: tarik kotak di bagian penting — bagian ini yang tampil diperbesar di tutorial; gambar utuh tetap bisa dilihat."
  - `annotate()` mengembalikan `{file, focus}` sesuai Interfaces.
  - `pickFocus(src, focus)`: pakai editor yang sama, hanya alat Fokus + Hapus fokus + tombol "Batal" dan "Simpan fokus"; gambar dimuat dari URL (`new Image()`, tanpa membaca piksel); fokus awal ditampilkan.
  - Pemanggil: `submit.html` → `const { file: f, focus } = await annotate(file); const blob = await compressImage(f); card._focus = focus;` (reset `card._focus = null` di `clearImage`). `admin.html` `uploadImageToGithub` → kembalikan juga `focus`.

- [ ] **Step 4: Run** `node apps/tutorial/test.mjs` — Expected: `semua cek lolos`.

- [ ] **Step 5: Commit** `git add apps/tutorial && git commit -m "Tutorial: alat Sorot dan Fokus di editor screenshot"`

### Task 2: Form usulan meneruskan fokus

**Files:**
- Modify: `apps/tutorial/site/submit.html:336-345, 455-466`

**Interfaces:**
- Consumes: `card._focus` dari Task 1.
- Produces: `pending_topics.steps[i].focus` (hanya bila langkah punya `imageRef` dan fokus).

- [ ] **Step 1:** Saat membangun `step` (baris ±463), tambahkan `if(imageRef && s.card._focus) step.focus = s.card._focus;` (ambil `card` lewat objek `filled` yang sudah ada).
- [ ] **Step 2:** Status pratinjau: `Siap dikirim (N KB)` + ` · fokus dipasang` bila ada fokus.
- [ ] **Step 3: Verify** `node apps/tutorial/test.mjs` → `semua cek lolos`; baca ulang diff: tidak ada `focus` tanpa `imageRef`.
- [ ] **Step 4: Commit** `git commit -am "Tutorial: fokus ikut terkirim di usulan"`

### Task 3: Admin — salin, atur, simpan fokus

**Files:**
- Modify: `apps/tutorial/site/admin.html` (persetujuan ±579-585, daftar usulan ±434-448, `renderSlideDetailHtml` ±688-720, handler unggah ±978-1000, hapus gambar ±1003-1012, simpan ±1015-1050, import ±340)

**Interfaces:**
- Consumes: `annotate()`/`pickFocus()` dari Task 1; `steps[i].focus` dari Task 2.
- Produces: `categories.items[].slides[i].focus`.

- [ ] **Step 1:** Persetujuan: tiap slide hasil `steps.map` ditambah `...(s.image && s.focus ? { focus: s.focus } : {})`.
- [ ] **Step 2:** Penanda: di daftar usulan dan tampilan langkah tayang, langkah berfokus diberi label kecil **"◎ Fokus dipasang"** di samping gambar.
- [ ] **Step 3:** `renderSlideDetailHtml`: simpan fokus awal di `data-focus` (JSON, kosong bila tidak ada); di mode edit, tombol **"Atur fokus"** di samping "Hapus gambar". Klik → `pickFocus(gambarSaatIni, fokusSaatIni)`; hasil `undefined` = tidak berubah, `null` = kosongkan, objek = simpan ke `li.dataset.focus`; status: "Fokus diubah. Klik Simpan."
- [ ] **Step 4:** Unggah gambar baru → `li.dataset.focus` = fokus dari editor (atau kosong). Hapus gambar → `li.dataset.focus = ''`.
- [ ] **Step 5:** Simpan langkah: objek slide baru ditambah `...(newImage && focus ? { focus } : {})` dengan `focus` dari `li.dataset.focus`.
- [ ] **Step 6: Verify** `node apps/tutorial/test.mjs` → `semua cek lolos`; grep `slides\[slideIndex\] =` dan blok persetujuan memuat `focus`.
- [ ] **Step 7: Commit** `git commit -am "Tutorial: Admin menyalin, mengatur, dan menyimpan fokus"`

### Task 4: Halaman tutorial menampilkan fokus

**Files:**
- Modify: `apps/tutorial/site/index.html` (`build()` ±532-536, CSS `.slide` ±254-262, render slide ±806-810, `goStep` ±849, `mountTut`)
- Test: `apps/tutorial/test.mjs`

**Interfaces:**
- Produces (inline, di antara komentar `// FOCUS:start` dan `// FOCUS:end`):
  - `focusOf(f)` → `{x,y,w,h}` atau `null`. Valid bila keempatnya angka berhingga, `x,y ≥ 0`, `w,h > 0`, `x+w ≤ 1.001`, `y+h ≤ 1.001`; dan bukan hampir seluruh gambar (`w ≥ .98 && h ≥ .98` → `null`).
  - `fitFocus(W, H, iw, ih, f)` → `{ w, h, x, y }` piksel: ukuran tampil gambar dan posisinya (left/top) di bingkai W×H. Skala `s = min(W/(f.w*iw), H/(f.h*ih))`; pusat kotak fokus di tengah bingkai; bila gambar tampil ≥ bingkai pada satu sumbu, posisi dijepit agar tidak ada area kosong (`x ∈ [W - iw*s, 0]`), bila lebih kecil, gambar ditengahkan di sumbu itu.

- [ ] **Step 1: Write the failing test** (di `test.mjs`)

```js
{
  const src = fs.readFileSync(new URL("./site/index.html", import.meta.url), "utf8");
  const a = src.indexOf("// FOCUS:start"), b = src.indexOf("// FOCUS:end");
  assert.ok(a > 0 && b > a, "blok FOCUS ada di index.html");
  const { focusOf, fitFocus } = new Function(src.slice(a, b) + "; return { focusOf, fitFocus };")();
  assert.deepEqual(focusOf({ x: .1, y: .2, w: .5, h: .25 }), { x: .1, y: .2, w: .5, h: .25 });
  for (const bad of [null, "x", { x: .1, y: .2, w: 0, h: .2 }, { x: .8, y: 0, w: .5, h: .2 }, { x: NaN, y: 0, w: .2, h: .2 }, { x: 0, y: 0, w: 1, h: 1 }]) assert.equal(focusOf(bad), null, JSON.stringify(bad));
  // bingkai 400x640, gambar 1080x2400, fokus area tengah lebar penuh setinggi 20%
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + " ≈ " + b);
  const c = fitFocus(400, 640, 1080, 2400, { x: 0, y: .4, w: 1, h: .2 });
  near(c.w, 400); near(c.h, 2400 * 400 / 1080); near(c.x, 0); near(c.y, 320 - 0.5 * 2400 * 400 / 1080);
  // fokus di pojok kiri atas: dijepit, tidak ada area kosong
  const r = fitFocus(400, 640, 1080, 2400, { x: 0, y: 0, w: .3, h: .1 });
  near(r.x, 0); near(r.y, 0); assert.ok(r.w > 400, "diperbesar");
  // fokus di pojok kanan bawah
  const q = fitFocus(400, 640, 1080, 2400, { x: .7, y: .9, w: .3, h: .1 });
  near(q.x, 400 - q.w); near(q.y, 640 - q.h);
}
```

- [ ] **Step 2: Run** `node apps/tutorial/test.mjs` — Expected: FAIL "blok FOCUS ada di index.html".

- [ ] **Step 3: Implement**
  - Blok `FOCUS` dengan `focusOf` dan `fitFocus` (fungsi biasa, tanpa akses DOM).
  - `build()`: tiap langkah dapat `focus: s.image ? focusOf(s.focus) : null`.
  - Render: langkah berfokus → `<div class="slide fz">` berisi `<div class="fwin">` (memenuhi area isi slide, `overflow:hidden`, sudut 14px, bayangan seperti img sekarang) dengan `<img ... data-zoom>` berposisi absolut. Langkah tanpa fokus tidak berubah.
  - `layoutFocus()`: untuk tiap `.fwin img` yang `naturalWidth > 0`, pasang `width/height/left/top` dari `fitFocus(fwin.clientWidth, fwin.clientHeight, naturalWidth, naturalHeight, focus)`. Dipanggil saat `load` tiap img dan dari `ResizeObserver` pada `#media` (dipasang di `mountTut`, dilepas saat tutorial lain dibuka).
  - Tombol perbesar: pada langkah berfokus tampil tulisan **"Lihat utuh"** (kelas tambahan, lebar otomatis); langkah lain tetap ikon bulat. Diatur di `goStep` di samping `$('zoom-btn').hidden = !s.image;`.
  - Lightbox tidak diubah (memakai `img.src` = gambar utuh).

- [ ] **Step 4: Run** `node apps/tutorial/test.mjs` — Expected: `semua cek lolos`.

- [ ] **Step 5: Lihat di browser:** sajikan `apps/tutorial/site` secara lokal dengan data contoh (`window.TUTORIAL_STATIC_DATA` berisi satu langkah berfokus dan satu tidak), screenshot lebar 390 dan 1300: langkah berfokus menampilkan area fokus memenuhi bingkai tanpa area kosong, "Lihat utuh" membuka gambar utuh; langkah tanpa fokus sama seperti sebelumnya.

- [ ] **Step 6: Commit** `git commit -am "Tutorial: langkah berfokus tampil diperbesar, Lihat utuh untuk gambar penuh"`

### Task 5: Terjemahan & README

**Files:**
- Modify: `apps/tutorial/i18n.js`
- Modify: `apps/tutorial/README.md` (bagian "Alur gambar")

- [ ] **Step 1:** Tambah entri Inggris untuk semua tulisan baru dari Task 1–4 ("Sorot", "Fokus", "Hapus fokus", "Simpan fokus", "Batal" bila belum ada, petunjuk Fokus, "fokus dipasang", "◎ Fokus dipasang", "Atur fokus", "Fokus diubah. Klik Simpan.", "Lihat utuh").
- [ ] **Step 2:** README: satu poin di "Alur gambar" — fokus disimpan sebagai `focus` di data langkah (bukan gambar baru), bisa diubah Admin lewat "Atur fokus" tanpa deploy.
- [ ] **Step 3: Verify** `node scripts/i18n-check.mjs` → tanpa `✗`; `node apps/tutorial/test.mjs` → `semua cek lolos`.
- [ ] **Step 4: Commit** `git commit -am "Tutorial: terjemahan dan catatan fokus screenshot"`
