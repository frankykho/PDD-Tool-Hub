# Cek OJK untuk carousel, video & caption (Copy Studio): rancangan

Tanggal: 10 Des 2026 · Status: menunggu persetujuan

## Kenapa
Setiap konten yang akan naik (carousel, video, caption) harus sesuai dengan **POJK 22/2023** tentang Pelindungan Konsumen dan Masyarakat di Sektor Jasa Keuangan dan **PADK 37/PADK.08/2025** tentang Penyediaan Informasi dan Penyampaian Informasi untuk Pemasaran Produk dan Layanan Jasa Keuangan. Cek caption yang sekarang ada (`shared/compliance.js`) hanya daftar kata yang "mengikuti semangat POJK". Cek itu tidak menyebut pasal, tidak bisa membaca gambar atau video, dan di beberapa aturan tidak sejalan dengan PADK 37.

## Yang diinginkan (keputusan user)
- Satu pengecekan sebelum konten naik untuk **carousel, video, dan caption**.
- **Tidak menahan apa pun.** Konten tetap bisa disetujui dan diterbitkan. Pengguna cukup tahu bagian mana yang **mungkin melanggar**.
- **Langsung ada rekomendasi** berupa kalimat pengganti atau tindakan perbaikan.
- Dipasang di **Copy Studio**, dengan **memperluas tab "Cek" yang sudah ada** (pendekatan A).
- **Tidak ada riwayat.** Hasil tampil sekali di layar.
- Aturan diambil dari **teks resmi** kedua peraturan, bukan dari ingatan.

## Bukan sasaran
- Tidak menahan persetujuan atau status Terbit di Content Planner.
- Tidak menyimpan hasil cek, file, atau transkrip.
- Tidak mengedit gambar atau video secara otomatis. Rekomendasi untuk visual berupa instruksi untuk desainer.
- Tidak menggantikan review Compliance. Hasil selalu diberi catatan "saran, bukan pengganti review Compliance".
- Tidak menambah tabel D1. Akun D1 sudah penuh, dan fitur ini juga tidak membutuhkan tabel.

## Pendekatan
- **A. Perluas tab Cek (dipilih).** Tab Cek mendapat tempat unggah carousel/video dan tombol "Cek dengan AI". Cek kata yang langsung muncul saat mengetik tetap ada. Satu tempat cek berarti satu hasil yang dipegang tim.
- **B. Tab baru "Cek OJK".** Tampilannya lebih lega, tapi ada dua tempat untuk mengecek caption yang hasilnya bisa berbeda. Ditolak.
- **C. Tanpa AI (daftar kata saja).** Cara ini tidak bisa membaca gambar dan video, dan tidak bisa membedakan iklan dari edukasi. Dibuang karena tidak memenuhi kebutuhan carousel dan video.

## Sumber aturan
Teks resmi sudah dibaca. Pasal yang berlaku untuk konten pemasaran:

**POJK 22/2023**
- Ps. 32(1): informasi jelas, akurat, jujur, mudah diakses, dan tidak berpotensi menyesatkan.
- Ps. 35(1)–(3): setiap penawaran, promosi, atau iklan mencantumkan nama/logo PUJK dan pernyataan "berizin dan diawasi oleh Otoritas Jasa Keuangan". Logo OJK dilarang dicantumkan.
- Ps. 36(2): dilarang menawarkan produk yang tidak berizin.
- Ps. 40(1): benturan kepentingan wajib disampaikan.

**PADK 37/2025, Lampiran I, II.C (Iklan) & IV (Pihak Ketiga)**
- II.C.1.a.1–3: bahasa Indonesia yang mudah dimengerti, tulisan terbaca jelas, dan istilah teknis dijelaskan.
- II.C.1.a.4–5: pernyataan "[PUJK] berizin dan diawasi oleh Otoritas Jasa Keuangan" terbaca jelas, **tanpa logo OJK atau tulisan yang mirip logo/tulisan OJK**. Di media sosial pernyataan ini boleh ada di gambar (horizontal), di caption, dan/atau voice over. Di video berupa tulisan dengan durasi yang proporsional dan/atau voice over.
- II.C.1.a.8 & IV.3.a: iklan bersama Pihak Ketiga (KOL, partner) tetap mencantumkan pernyataan izin. Pihak Ketiga menyebut identitas dan kaitannya dengan PUJK.
- II.C.1.a.9: tanda asteris (\*) hanya untuk keterangan lanjutan yang disertai **rujukan spesifik**, terbaca, dan tidak menyembunyikan kualitas, kinerja, harga, atau syarat promo.
- II.C.1.a.10: cashback atau pengembalian uang: syaratnya jelas dan lengkap (kondisi, nilai, jangka waktu, cara mendapatkan).
- II.C.1.a.11: hadiah: syarat ikut, masa berlaku, jumlah hadiah, jangka waktu, jenis, mekanisme penyerahan, dan periode undian. **Dilarang memakai "selama persediaan masih ada"** atau kata yang bermakna sama. Rincian boleh lewat link/QR.
- II.C.1.b.1: tidak memakai superlatif ("paling", "nomor satu", "satu-satunya", "top", kata "ter-" yang bermakna superlatif) kecuali disertai bukti dari lembaga independen beserta periode penilaiannya.
- II.C.1.b.2: kinerja historis disertai penafian bahwa kinerja masa lalu tidak mengindikasikan proyeksi kinerja.
- II.C.1.b.3: data riset tidak dimanipulasi, sumbernya disebut, paling lama 2 tahun, independen, dan bukan data internal.
- II.C.1.c: manfaat, biaya, dan risiko disampaikan sesuai kondisi sebenarnya.
- II.C.1.d.1–3: rujukan spesifik (link lengkap di caption, keterangan tindakan untuk hyperlink, dan di video ditayangkan sepanjang iklan). Akses ke S&K tanpa biaya.
- II.C.1.e.1: kata "gratis/free" hanya boleh kalau tanpa upaya atau biaya apa pun. Kalau ada syarat, namanya hadiah.
- II.C.1.e.2: tidak memakai kata yang eksesif ("aman", "pasti aman", "tidak mengandung risiko", "bebas risiko", "dijamin untung").
- II.C.1.e.3: penafian untuk risiko yang dikecualikan dari penjaminan.
- II.C.1.e.4: testimoni harus wajar dan bisa dibuktikan. Testimoni atau endorse hasil kerja sama di akun pribadi diberi keterangan **promosi berbayar**.
- II.C.1.e.6: iklan multiproduk menjelaskan manfaat, risiko, syarat, dan biaya per produk.
- II.C.1.e.7: tampilan uang wajar dan bertanda "spesimen".
- II.C.1.e.8: tidak merendahkan pihak lain dan tidak meniru iklan PUJK lain.
- II.C.1.e.9: iklan hadiah tidak semata-mata menonjolkan hadiah, bonus, atau poin.
- II.C.4: penempatan produk di kegiatan Pihak Ketiga diberi keterangan bahwa itu iklan.
- **II.C.5: pengecualian.** Aturan iklan tidak berlaku bila materi tidak memuat (a) ajakan memakai merek tertentu, (b) manfaat produk, atau (c) data atau kinerja produk. Konten edukasi murni masuk ke sini, tapi tetap terikat Ps. 32(1).
- Lampiran III: contoh iklan benar dan salah per aturan di atas.

**Aturan internal (bukan dari kedua peraturan ini):** larangan ajakan beli/jual saham tertentu dan target harga. Aturan ini tetap dipakai, tapi diberi label "Aturan internal".

Teks POJK diambil dari peraturan.go.id dan teks PADK dari salinan paralegal.id. Situs OJK menolak unduhan otomatis. Isinya cocok dengan abstrak di halaman resmi OJK.

## Tampilan (tab Cek)
1. **Kartu kiri:** tetap ada pilihan platform, kotak caption, meter, dan tombol izin/hashtag. Di bawahnya ditambah:
   - **Lampiran visual** (opsional): unggah **gambar carousel** (beberapa gambar, urutan file = urutan slide, ada thumbnail bernomor dan tombol hapus per gambar) **atau satu video**.
   - Tombol **"Cek dengan AI"** menggantikan "Perbaiki dengan AI". Tombol tetap berfungsi tanpa lampiran (caption saja).
   - Saat bekerja muncul status bertahap: "Mengambil suara video…", "Mengambil cuplikan…", "AI memeriksa…".
2. **Kartu kanan "Hasil cek":**
   - Baris **jenis konten** dari AI: *Iklan* atau *Edukasi (dikecualikan dari aturan iklan, PADK II.C.5)*, beserta alasan satu kalimat.
   - **Daftar temuan** dengan tiga tingkat: *Kemungkinan melanggar* (error), *Perlu dicek* (warn), *Saran* (info). Setiap temuan menampilkan: **lokasi** (Caption / Slide 3 / Video 0:12), kutipan bagian yang bermasalah, alasan, **acuan pasal**, dan **rekomendasi**. Rekomendasi berupa kalimat pengganti dengan tombol Salin, atau tindakan untuk desainer.
   - Temuan dari daftar kata (instan) dan dari AI tampil dalam satu daftar. Temuan daftar kata yang sama dengan temuan AI tidak ditampilkan dua kali (dedup berdasarkan id aturan + lokasi caption).
   - **Caption versi perbaikan** dari AI dengan tombol "Pakai teks ini" (memakai ulang `ckFixBox`).
   - Penanda di teks dan pratinjau "lainnya" tetap seperti sekarang.
   - Catatan tetap: "Saran otomatis menurut POJK 22/2023 dan PADK 37/PADK.08/2025. Bukan pengganti review Compliance."
   - Untuk video ada catatan: "Video dicek dari suara dan beberapa cuplikan gambar. Teks yang tampil sekilas bisa terlewat."

## Perubahan di balik layar

### 1. `shared/compliance.js`: aturan disesuaikan dengan PADK 37
Setiap aturan mendapat kolom `ref` (mis. `"PADK 37 II.C.1.b.1"`). Kolom ini ikut di setiap temuan `checkCopy` dan tampil di UI. Perubahan aturan:
- `superlatif`: tambah "satu-satunya", "top", dan kata "ter-" superlatif yang umum di konten investasi (terbaik, termurah, tertinggi, teraman, terbesar, terpercaya, terlengkap, termudah, tercepat, terdepan, terkuat). Pesannya: sertakan sumber lembaga independen + periode, atau ganti kata.
- `janji` → sebagai error tetap: pasti/dijamin untung, bebas/tanpa risiko, tidak akan rugi. Tambah "pasti aman", "dijamin aman", "100% aman", "tidak mengandung risiko". Ref: PADK II.C.1.e.2. Kata "aman" saja di dekat kata produk investasi menjadi **info** ("PADK menyebut 'aman' sebagai kata eksesif bila tanpa penjelasan").
- `snk` dipecah:
  - Promo (cashback, hadiah, bonus, voucher, diskon, undian, giveaway) tanpa S&K → warn (ref II.C.1.a.10–11).
  - "S&K berlaku" atau tanda \* **tanpa link/URL/QR** di teks → warn "tambahkan rujukan spesifik (link lengkap atau QR)" (ref II.C.1.a.9, d.1).
- `gratis` (baru): "gratis/free" → warn "hanya boleh bila tanpa syarat atau biaya apa pun; kalau ada syarat, sebut sebagai hadiah" (ref II.C.1.e.1).
- `persediaan` (baru): "selama persediaan masih ada", "persediaan terbatas", "kuota terbatas", "stok terbatas" → error (ref II.C.1.a.11).
- `kinerja`: tetap. Penafian yang diterima ditambah "tidak mengindikasikan" (ref II.C.1.b.2).
- `izin`: frasa yang dicari "berizin dan diawasi oleh Otoritas Jasa Keuangan". Bila hanya ada "diawasi OJK" (singkatan) → info "PADK menulis 'Otoritas Jasa Keuangan' lengkap". Bila tidak ada sama sekali → warn seperti sekarang (ref POJK Ps. 35(1); PADK II.C.1.a.4–5).
- `ajakan`: tetap, dengan ref `"Aturan internal"`.
- `fomo`, `teriak`, `risiko`: tetap. `fomo` diberi ref POJK Ps. 32(1) (berpotensi menyesatkan). `risiko` diberi ref PADK II.C.1.c.
- `RULES_PROMPT` diperbarui sesuai daftar di atas. Prompt ini dipakai AI tool lain, jadi tulisan AI di tool lain ikut patuh.
- Ekspor baru `OJK_RULES`: daftar aturan ringkas per pasal (teks dari bagian "Sumber aturan") untuk prompt AI pemeriksa. Daftar pasal cukup ditulis di satu tempat.
- Pemakai lain `checkCopy` (Content Planner, Fund Insight, Market News) otomatis ikut memakai aturan baru. Bentuk hasilnya tetap sama, hanya bertambah kolom `ref`.

### 2. Copy Studio, server: `POST /api/ojk`
- Masukan: `{ caption, platform, images?: [{mime, b64}], video?: { duration, transcript: [{t, text}], frames: [{t, mime, b64}] } }`. Pilihannya gambar *atau* video, tidak keduanya.
- Validasi: maksimal 10 gambar carousel, maksimal 10 cuplikan video, setiap gambar ≤ 1,5 MB base64, mime jpeg/png/webp, transkrip ≤ 20.000 karakter, caption ≤ 6.000 karakter. Hanya same-origin (`HUBSSO.sameOrigin`), seperti rute POST lain.
- Memakai **1 jatah** `spend(env, "ai", COPY_AI_DAILY)`.
- Memanggil `aiVision` (sudah ada di `shared/ai.js`: Claude → Gemini → Workers AI vision). Bila tidak ada gambar maupun cuplikan, memakai `ai` biasa.
- System prompt: `OJK_RULES` + nama perusahaan dari profil (`brand.company`) untuk kalimat izin yang benar + glosarium panduan gaya. Isinya juga instruksi untuk menentukan jenis konten dulu (iklan/edukasi, II.C.5), menyebut lokasi setiap temuan, **tidak mengarang pasal di luar daftar**, dan menulis rekomendasi berupa kalimat pengganti yang siap pakai.
- Keluaran AI berupa JSON yang diurai fungsi murni `parseOjk(raw)` → `{ type: "iklan"|"edukasi", typeReason, findings: [{ level, ref, where, quote, why, fix }], caption }`. Nilai `level` dan `where` dinormalkan. Temuan dengan `ref` di luar daftar pasal dibuang. Bila JSON gagal diurai → error yang jelas.
- Kegagalan AI → pesan error. Hasil daftar kata di layar tetap tampil.
- **Penyedia AI di produksi:** worker Copy Studio punya secret `GEMINI_API_KEY` dan `GROQ_API_KEY`, tanpa `ANTHROPIC_API_KEY` (dicek 10 Des 2026 lewat `wrangler secret list`). Jadi pemeriksa visual berjalan di **Gemini paket gratis**. Konsekuensinya:
  - Jalur Gemini di `aiVision` ditambah opsi JSON (`generationConfig.responseMimeType: "application/json"`), mengikuti cara `ai()` meminta JSON dari Gemini. Opsi ini dibuat opsional, supaya pemakai `aiVision` yang lain tidak berubah.
  - Bila Gemini gagal (kuota habis atau error) dan jalur berikutnya Workers AI vision, kirim **paling banyak 4 gambar**: slide pertama, slide terakhir, dan dua slide di antaranya yang jaraknya merata. Ini model kecil. Bila tetap gagal, server memeriksa **caption + transkrip saja** lewat `ai()` (Groq/Workers AI), dan hasilnya diberi catatan "Gambar tidak ikut dicek karena AI pembaca gambar sedang tidak tersedia."
  - Setiap hasil menampilkan nama model yang dipakai, seperti tombol AI lain di Copy Studio.

### 3. Copy Studio, browser (tab Cek)
- **Gambar:** dikecilkan di browser ke sisi terpanjang 1280 px, JPEG kualitas 0,82. Cara yang sama sudah dipakai di tab Ubah ukuran.
- **Video:**
  - Transkrip: memakai ulang kode tab Subtitle (decode audio → potongan WAV 16 kHz ±20 detik → `/api/transcribe`). Kode itu dipindah menjadi fungsi bersama yang dipakai tab Subtitle dan tab Cek. Tiap potongan memakai jatah `stt` seperti sekarang.
  - Cuplikan: 8 frame merata + frame 0,5 detik sebelum akhir (pernyataan izin sering ada di akhir), lewat `<video>` + canvas, sisi terpanjang 1024 px.
  - Batas durasi video **10 menit**. Video yang lebih panjang ditolak dengan pesan.
- Tombol "Perbaiki dengan AI" dan alur `kind: "fix"` di tab Cek diganti "Cek dengan AI". Prompt `fix` di server dihapus bila tidak dipakai di tempat lain.
- Hasil AI digabung dengan hasil `Compliance.check` yang sudah ada. Setiap temuan menampilkan `ref`.

### 4. Menggabungkan hasil daftar kata dan AI
- Sebelum AI dijalankan, yang tampil hanya temuan daftar kata, seperti sekarang.
- Setiap aturan di `RULES` mendapat tanda `ad: true` bila hanya berlaku untuk iklan: superlatif, snk, rujukan, gratis, persediaan, kinerja, izin. Aturan janji, ajakan, fomo, teriak, glosarium, panjang, dan hashtag tetap berlaku untuk semua konten.
- Setelah AI selesai:
  - Jenis **edukasi** → temuan daftar kata dengan `ad: true` disembunyikan. Ada satu baris kecil "N catatan aturan iklan disembunyikan karena konten edukasi (PADK II.C.5)" dengan tombol "tampilkan".
  - Keluaran AI punya kolom `izin: "caption" | "gambar" | "voice over" | "tidak ada"`. Bila izin ada di gambar atau voice over, temuan daftar kata `izin` disembunyikan.
- Duplikat: `OJK_RULES` memakai **id yang sama** dengan `RULES` untuk aturan yang beririsan (superlatif, janji, snk, rujukan, gratis, persediaan, kinerja, izin, ajakan). Aturan yang hanya bisa dicek AI punya id sendiri (mis. `testimoni`, `uang`, `logo_ojk`, `kompetitor`, `riset`). AI mengembalikan `rule` (id) di setiap temuan. Bila id sama dan lokasinya caption, **temuan AI yang ditampilkan** karena punya kalimat pengganti, dan temuan daftar kata disembunyikan.
- Id di luar `OJK_RULES` dibuang oleh `parseOjk`. "Aturan internal" (ajakan) termasuk id yang sah.
- Nama perusahaan untuk kalimat izin: `brand.company` dari profil, lalu `brand.short`. Bila keduanya kosong, dipakai "[nama perusahaan]".

## Keputusan saya (boleh dikoreksi)
- "Cek dengan AI" **menggantikan** "Perbaiki dengan AI", supaya tidak ada dua tombol AI untuk caption. Caption versi perbaikan tetap ada di hasil cek.
- Kata "aman" saja hanya ditandai sebagai **saran**, bukan "kemungkinan melanggar", karena kata ini sering dipakai wajar (mis. "data Anda aman").
- Singkatan "diawasi OJK" ditandai sebagai **saran** untuk ditulis lengkap. PADK selalu menulis "Otoritas Jasa Keuangan" lengkap, tapi tidak tegas melarang singkatan.
- Batas: 10 gambar, video 10 menit, 8 + 1 cuplikan.
- Gambar dan video tidak disimpan di server. Semuanya hanya dikirim ke AI saat dicek.
- Setelah AI selesai, **putusan AI yang dipegang**. Konten edukasi menyembunyikan catatan aturan iklan, dan izin yang ada di gambar/voice over menyembunyikan peringatan "belum ada izin". Catatan yang disembunyikan tetap bisa dibuka.
- Temuan kembar: versi AI yang tampil karena punya kalimat pengganti.
- Kalau Gemini sedang tidak bisa dipakai: kirim gambar lebih sedikit, dan kalau tetap gagal, cek caption + suara saja dengan catatan bahwa gambar tidak ikut dicek.

## Untuk pembangun
- Tata letak, kelas CSS, dan pola tombol mengikuti tab Cek yang ada. Tidak ada gaya baru selain yang perlu untuk thumbnail slide dan baris acuan pasal.
- Tes: perbarui `apps/copy-studio/test.mjs` untuk aturan yang berubah (superlatif baru, gratis, persediaan, S&K tanpa rujukan, izin lengkap vs singkatan, `ref` ada di setiap temuan, `complianceScript()` tetap jalan di browser). Tambah tes `parseOjk` (JSON sah, JSON rusak, ref di luar daftar dibuang, level tak dikenal dinormalkan) dan tes validasi masukan `/api/ojk`.
- Teks UI melalui `i18n.js` Copy Studio seperti teks lain.
