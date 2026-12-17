# Fund Evaluator (Fund Insight): rancangan

Tanggal: 17 Des 2026 · Status: menunggu persetujuan

## Kenapa
Sales, tim internal, dan nasabah butuh cara cepat melihat reksa dana mana yang **konsisten** unggul di kategorinya. Fund Evaluator me-ranking reksa dana per kategori berdasarkan return di 6 periode, lalu menjumlahkan peringkatnya jadi satu skor. Cara bacanya: produk yang peringkatnya bagus di semua periode = konsisten; produk yang peringkat periode pendeknya jauh lebih baik dari periode panjang = layak diperhatikan (dijelaskan lisan oleh sales, bukan ditulis sebagai penilaian).

## Yang diinginkan (keputusan user)
- Ranking **per kategori**, berdasarkan **return** di 6 periode: **1 bln, 3 bln, 6 bln, 1 thn, 2 thn, 3 thn**.
- **Total skor = jumlah 6 peringkat.** Juara 1 di semua periode = skor 6. Makin kecil makin bagus.
- Produk yang **belum punya return 3 tahun tidak masuk daftar** (skornya tidak bisa dibandingkan).
- Peringkat tiap periode dihitung **hanya di antara produk yang masuk daftar**, supaya skala peringkat sama di 6 periode.
- Skor seri: peringkat 3 thn yang lebih baik di atas (lalu 2 thn).
- **Dua tampilan:**
  - **Internal** (sales & tim, login): semua reksa dana di pasar pada kategori itu; produk KISI ditandai.
  - **Nasabah** (link tanpa login per kategori): **hanya produk KISI**, tapi peringkat & skor tetap **dari seluruh pasar** (peringkat tiap periode di antara N produk pasar). Kartu nasabah menampilkan 6 peringkat periode + total skor, **tanpa** posisi keseluruhan (#x dari N), sesuai contoh tampilan yang disetujui. * Keputusan "sementara"; user berhak menampilkan peringkat di antara produk KISI saja dengan keterangan, jadi perubahan itu nanti harus kecil (lihat "Dasar peringkat nasabah").
- **PDF untuk nasabah**, satu file per kategori, ikut dibuat otomatis bersama PDF produk.
- **Label tren tanpa penilaian**, hanya fakta peringkat:
  - ▲ "Peringkat periode pendek lebih baik dari periode panjang"
  - ▼ "Peringkat periode pendek lebih rendah dari periode panjang"
  - "Peringkat merata di semua periode"
  - Tabel internal memakai versi singkat: "▲ Pendek lebih baik" / "▼ Pendek lebih rendah" / "Merata".
  - **Tanpa** kalimat penjelasan soal manajer/strategi berubah; sales menyampaikannya lisan.
- Disclaimer standar tetap ada di nasabah & PDF: "Kinerja masa lalu tidak menjamin kinerja masa depan. Baca prospektus sebelum berinvestasi."

## Bukan sasaran
- Tidak memakai rating bintang, Sharpe, atau drawdown di skor. Murni peringkat return.
- Tidak ada bobot periode. Semua periode bobotnya sama (jumlah peringkat).
- Tidak memasukkan produk berumur < 3 tahun dengan cara apa pun (tidak ada daftar "pendatang baru").
- Tidak menambah tabel D1 (akun D1 penuh). Hasil nasabah masuk data ringkas yang sudah ada (`meta` k='rt').
- Tidak menambah menu di purwarupa `/m`.

## Pendekatan
- **A. Ikut pola rating bintang (dipilih).** Dihitung di halaman dari data pasar lengkap (`MKT`). Hasil untuk produk KISI ditambahkan ke data ringkas (`slimOf` → `/api/rt`) yang sudah dibuat tiap hari oleh job PDF. Halaman nasabah membaca data ringkas. Satu rumus, angka sama dengan bagian lain Fund Insight.
- **B. Dihitung di server saat tarik data.** Ditolak: rumus return harus ditulis ulang di server, jadi ada dua versi yang bisa berbeda.
- **C. Internal saja + PDF statis.** Ditolak sebagai jalan utama karena nasabah tidak bisa memilih kategori sendiri; PDF tetap dibuat **sebagai tambahan** dari A (permintaan user).

## Cara kerja

### Data & periode
- Sumber: `mRows()` (seluruh pasar dari `MKT.latest`). Sudah ada `ret.m1, m3, m6, y1, y3` dari sumber data.
- **Return 2 thn belum ada** dan dihitung dari snapshot pasar (`mktsnap`, akhir bulan 37 bulan terakhir, lihat `mktDates()`): `NAB terbaru ÷ NAB snapshot akhir bulan yang paling dekat dengan (tanggal NAB terbaru − 2 tahun) − 1`, dalam persen.
  - shortcut: snapshot akhir bulan bisa meleset sampai ±15 hari dari tepat 2 tahun; semua produk memakai tanggal yang sama sehingga peringkat tetap adil. Ganti ke NAB harian bila sumber suatu saat menyediakan return 2 tahun.
- Kategori = `TYPES` yang sudah ada: Pasar Uang, Pendapatan Tetap, Campuran, Saham, Indeks.

### Syarat masuk daftar (keputusan builder ditandai *)
- Punya return keenam periode (termasuk 3 thn dari sumber dan 2 thn hasil hitung).
- NAB masih diperbarui: aturan yang sama dengan `kBase` (`KC.maxLag`). *
- Dana kelolaan ≥ minimum yang sama dengan rating bintang (`MIN_AUM` = Rp 10 miliar; **bukan** `KC.minAum` = Rp 100 miliar milik daftar pilihan). Disetujui user; dana kelolaan juga ditampilkan di semua tampilan — supaya produk sangat kecil tidak memuncaki daftar karena satu-dua transaksi.
- **Cek pertama saat membangun:** pastikan `mktsnap` benar-benar berisi NAB seluruh pasar di snapshot ±24 bulan lalu. Kalau tidak, tidak ada produk yang punya return 2 thn dan daftar kosong; jalankan backfill dulu.

### Perhitungan (fungsi murni, diuji di `test.mjs`)
- Per periode: urut return tertinggi → peringkat 1. Return sama = peringkat sama (1, 2, 2, 4).
- Skor = jumlah 6 peringkat. Urut skor naik; seri → peringkat 3 thn, lalu 2 thn.
- Warna sel (dipilih: angka + warna kuartil): peringkat ÷ jumlah produk → hijau tua (25% teratas), hijau muda, kuning, merah (25% terbawah).
- Tren: `d = (rata-rata peringkat 1T/2T/3T − rata-rata peringkat 1B/3B/6B) ÷ n`. `d ≥ 0,25` → ▲, `d ≤ −0,25` → ▼, selain itu "Merata". * (ambang 0,25 = selisih seperempat daftar)

### Tampilan internal
- Menu baru **"Evaluator"** di nav utama, sesudah Screener (`data-v="eval"`).
- Kontrol: pilih kategori; centang "Hanya produk KISI"; keterangan "N reksa dana berumur ≥ 3 tahun · data per <tanggal>".
- Tabel: #, Reksa dana (tag KISI), MI, Dana kelolaan (Rp miliar/triliun, format yang sudah dipakai di Semua RD), 1B 3B 6B 1T 2T 3T (peringkat + warna kuartil), Total skor, Tren (singkat). Baris KISI berlatar hijau muda.
- Klik nama: produk KISI → halaman produk; produk lain → detail pasar yang sudah ada (`/api/xfund`).
- Tombol: **Salin link nasabah** (link `/e/<kategori>`) dan **Unduh PDF** (kategori yang dipilih).
- Tab **Rumus** mendapat satu baris penjelasan cara hitung Evaluator, mengikuti pola baris lain di sana.

### Tampilan nasabah
- Rute publik tanpa login: `/e/<slug>`; slug = `pasar-uang`, `pendapatan-tetap`, `campuran`, `saham`, `indeks`. Slug lain → 404. Dilayani seperti `/profil`: `html('window.NAS_VIEW="eval";window.EV_TYPE=…', true)`.
- Membaca **data ringkas** (`/api/rt`), bukan data pasar lengkap (yang tertutup untuk publik).
- Isi: judul "Peringkat Reksa Dana <Kategori>", keterangan "Peringkat return di antara N reksa dana <kategori> di pasar yang berumur ≥ 3 tahun. Data per <tanggal>." Lalu satu kartu per produk KISI yang masuk daftar: nama, dana kelolaan, total skor, label tren (versi panjang), 6 peringkat. Disclaimer di bawah. Tombol "Unduh PDF".
- Kategori tanpa produk KISI yang masuk daftar: pesan singkat "Belum ada produk di kategori ini yang berumur 3 tahun."

### Dasar peringkat nasabah
- Data ringkas menyimpan peringkat **pasar** produk KISI + `n` pasar. Bila nanti user memilih "peringkat di antara produk KISI", cukup ubah satu tempat (di pembuat data ringkas) dan teks keterangan menjadi "Peringkat di antara N reksa dana <kategori> yang tersedia di KISI". Tidak perlu dibangun sekarang.

### Data ringkas
- `slimOf()` menambah kunci `ev`: `{ at, t: { <jenis>: { n, f: { <pid>: [r1B, r3B, r6B, r1T, r2T, r3T] } } } }` hanya untuk produk KISI. Dana kelolaan tidak perlu disimpan lagi: sudah ada di `m.latest.f[pid][1]` data ringkas. Skor & tren dihitung ulang di halaman dari 6 angka itu (satu fungsi yang sama dengan internal).
- `rtValid` tidak diwajibkan punya `ev` (data ringkas lama tetap sah; halaman nasabah menampilkan "data belum tersedia" bila `ev` tidak ada).

### PDF
- Fungsi halaman baru (mis. `evalPdf(jenis)`), dibuat seperti `pdf()` yang sudah ada: A4, logo **iKISI "Elevate Your Investing"** (`assets/brand/ikisi-color.png`, salinan dari `brand/`), isi sama dengan tampilan nasabah dalam bentuk tabel (termasuk kolom dana kelolaan), ditambah paragraf "Cara membaca", disclaimer, dan pernyataan "berizin dan diawasi OJK" mengikuti PDF produk yang ada.
- `jobs/pdf-generator/make-pdf.mjs`: setelah data ringkas dibuat, buat `out/eval-<slug>.pdf` untuk tiap kategori; masukkan ke `keep.txt`.
- Rute `/pdf/eval-<slug>` memakai `pdfFile()` yang sudah ada (fallback ke `/e/<slug>`). Tombol "Unduh PDF" di kedua tampilan mengarah ke sini; di internal juga boleh memanggil `evalPdf` langsung untuk data terbaru.

### Bahasa
- Teks baru ikut pola `i18n.js` (Indonesia + Inggris) seperti menu lain.

## Pengujian
- `test.mjs`: fungsi peringkat (seri, urutan skor & tie-break, tren di ketiga ambang), return 2 thn dari snapshot contoh, rute `/e/saham` 200 tanpa login dan `/e/xyz` 404, `rtValid` tetap menerima data ringkas tanpa `ev`.
- Coba manual: menu Evaluator dengan data asli, link nasabah, dan satu PDF hasil job.

## Diserahkan ke builder
- Tata letak detail dan gaya CSS, mengikuti komponen tabel & kartu yang sudah ada.
- Nama fungsi dan letaknya di `worker.js`.
