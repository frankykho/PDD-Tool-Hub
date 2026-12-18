# Tutorial: Fokus screenshot & kotak sorot hijau

Tanggal: 2026-12-18 · App: `apps/tutorial`

## Maksud

Screenshot yang diunggah biasanya screenshot HP (tinggi, lebar ±1080 px). Di halaman tutorial, gambar ditampilkan utuh di bingkai yang lebih kecil, sehingga bagian penting (tombol yang harus ditekan) jadi kecil. Pengusul/admin ingin bisa memilih **bagian yang difokuskan**: bingkai langkah langsung menampilkan bagian itu diperbesar, sementara **screenshot utuh tetap bisa dilihat nasabah**.

Selain itu, editor anotasi diberi alat **kotak sorot hijau bersudut membulat** untuk menandai bagian yang di-highlight. Ini berbeda dengan fokus: kotak hijau digambar ke gambar (seperti anotasi lain), fokus tidak mengubah gambar.

## Keputusan user

- Gambar utuh tetap harus bisa dilihat nasabah.
- Saat nasabah membuka langkah, yang pertama tampil **langsung bagian fokus** (bukan gambar utuh dulu lalu dianimasikan).
- Cara 1: yang disimpan hanya **posisi fokus** di data langkah; halaman tutorial yang memperbesar. Tidak ada file gambar kedua.
- Tambah alat kotak sorot hijau rounded di editor screenshot, terpisah dari fokus.

## Pendekatan yang ditimbang

1. **Posisi fokus disimpan sebagai data, halaman yang memperbesar** — dipilih. Ubah fokus = simpan data, langsung berlaku tanpa commit gambar/deploy; bisa dipasang di tutorial lama; "Perbesar" pakai file yang sama. Kekurangan: ketajaman tergantung resolusi asli (maks lebar 1080 px).
2. Buat file potongan kedua saat disetujui — ditolak: tiap ubah fokus perlu commit gambar + deploy, file dobel.
3. Zoom otomatis ke area anotasi — ditolak: tidak semua screenshot dianotasi, dan anotasi sudah menyatu ke gambar (posisinya tidak terbaca).

## Tujuan

- Alat **Fokus** di editor anotasi (`site/annotate.js`): tarik satu kotak; menggambar ulang mengganti kotak lama; bisa dihapus. Tidak digambar ke gambar hasil. Ditampilkan di editor sebagai garis putus-putus dengan area luar diredupkan.
- Alat **Sorot** di editor anotasi: kotak sudut membulat warna hijau, digambar ke gambar hasil seperti Kotak merah. Ikut Urungkan.
- Data langkah mendapat field opsional `focus: {x, y, w, h}` — pecahan 0–1 dari lebar/tinggi gambar (x,y = pojok kiri atas). Tanpa `focus` = tampil utuh seperti sekarang.
- **Form usulan** (`site/submit.html`): fokus yang dipilih di editor ikut tersimpan di langkah usulan (`pending_topics.steps[i].focus`).
- **Admin** (`site/admin.html`):
  - Saat menyetujui usulan, `focus` ikut disalin ke `slides` tutorial (sekarang kode persetujuan hanya menyalin image/title/desc/text — harus ditambah).
  - Di daftar langkah tutorial yang sudah tayang: tombol **"Atur fokus"** pada langkah bergambar, membuka editor khusus fokus di atas gambar yang sudah ada (tanpa unggah ulang), lalu tersimpan lewat tombol Simpan yang sudah ada. Fokus bisa dihapus.
  - Unggah gambar baru di Admin lewat editor anotasi: fokus dari editor dipakai; mengganti/menghapus gambar menghapus fokus lama.
  - Simpan langkah (`btn-save-slide`) dan migrasi gambar ImgBB tidak boleh membuang `focus`.
- **Halaman tutorial** (`site/index.html`):
  - `build()` membaca `focus` dan memvalidasinya (angka, 0 ≤ x,y; w,h > 0; x+w ≤ 1; y+h ≤ 1, dengan toleransi kecil). Tidak valid = diabaikan (tampil utuh).
  - Langkah dengan fokus: bingkai (`.slide`) menampilkan area fokus diperbesar sebesar mungkin tetapi seluruh kotak fokus tetap terlihat, berpusat di tengah kotak fokus; bila bingkai lebih lebar/tinggi dari kotak, sisa ruang diisi gambar di sekitarnya (bukan area kosong), kecuali sudah mentok tepi gambar. Tampilan menyesuaikan saat ukuran layar berubah.
  - Ketuk gambar / tombol Perbesar membuka lightbox dengan **screenshot utuh** (perilaku lightbox yang ada: cubit, geser, ketuk dua kali).
  - Ada penanda bahwa yang tampil sebagian, agar nasabah tahu bisa melihat utuh: tombol perbesar pada langkah berfokus diberi tulisan **"Lihat utuh"** (bukan ikon saja). *Panggilan saya.*
- Terjemahan Inggris untuk tulisan baru di `apps/tutorial/i18n.js` ("Fokus", "Sorot", "Lihat utuh", "Atur fokus", petunjuk editor, dll).

## Bukan tujuan

- Gambar kecil di daftar tutorial (`thumb`), fitur **Konten** (carousel/story/WA), dan lightbox tetap memakai gambar utuh. *Panggilan saya.*
- Tidak membuat file gambar potongan; tidak mengubah alur commit gambar ke GitHub.
- Tidak ada zoom/animasi otomatis dari utuh ke fokus.
- Tidak mengubah Firestore rules kecuali bila ternyata menolak field `focus` (dari pembacaan: `pending_topics.steps` hanya dicek sebagai list 1–15, isinya tidak dicek; builder memastikan juga aturan `categories`).

## Batasan

- Kotak fokus minimal ±15% lebar gambar (supaya perbesaran tidak lebih dari ±6× dan tidak terlalu buram). *Panggilan saya; angka pasti diserahkan ke builder.*
- Warna Sorot: hijau terang yang kontras di screenshot terang maupun gelap (mis. `#16A34A`), tebal garis sama dengan Kotak merah. Kotak merah yang ada sudah sedikit membulat (radius `lw*2`), jadi Sorot dibuat jelas berbeda: radius lebih besar (±`lw*4`) dan isian hijau tembus pandang tipis (±12%) supaya terbaca sebagai "sorotan". *Panggilan saya.*
- Firestore rules tidak perlu diubah: isi `pending_topics.steps` tidak dicek dan tulis `categories` hanya dicek `isAdmin()` (sudah dicek pengecek). Migrasi ImgBB, pindah/ganti nama topik, dan "Export HTML Lengkap" sudah menyalin objek langkah utuh, jadi `focus` ikut.
- Data lama tanpa `focus` harus tampil persis seperti sekarang.
- Aksesibilitas: tombol "Lihat utuh" tetap bisa difokus keyboard; alt gambar tidak berubah.
- Tidak ada dependensi baru; ikuti pola file yang ada (ES module `annotate.js`, skrip inline di HTML).

## Diserahkan ke builder

- Bentuk API `annotate()` agar bisa mengembalikan file **dan** fokus (dua pemanggil: submit.html, admin.html), serta mode "fokus saja" untuk gambar yang sudah tayang.
- Cara teknis memperbesar di halaman (transform pada img dalam wadah overflow hidden, atau lainnya) dan fungsi hitung posisinya — sebaiknya fungsi murni yang bisa dites.
- Tampilan fokus di pratinjau Admin (usulan masuk) — cukup ditandai garis putus-putus di pratinjau.
- Pembulatan angka fokus (mis. 4 desimal).
