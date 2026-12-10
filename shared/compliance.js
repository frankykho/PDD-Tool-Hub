// Cek kepatuhan & panjang teks pemasaran (caption, push notif, subject email) — satu aturan untuk semua tool.
// Aturan mengikuti semangat POJK perlindungan konsumen & etika iklan produk investasi: tidak menjanjikan untung,
// tidak mengajak transaksi saham tertentu, klaim superlatif perlu dasar, promo menyebut S&K, ada pengingat risiko & izin OJK.
// Hasilnya saran untuk tim, bukan pengganti review compliance.
//
// Di server:  import { checkCopy, PLATFORMS } from "../../shared/compliance.js";
// Di browser: sisipkan complianceScript() ke HTML -> window.Compliance.check(teks, { platform, glossary })
//
// level: "error" = harus diperbaiki, "warn" = periksa lagi, "info" = saran.

/** Batas per platform. max = batas keras; rec = panjang yang disarankan; fold = karakter yang terlihat sebelum "lainnya";
 *  tags = maks. hashtag; short = teks pendek (tanpa cek disclaimer/izin/kinerja). */
export const PLATFORMS = {
  ig: { label: "Instagram (feed / Reels)", max: 2200, fold: 125, tags: 30, recTags: 5 },
  tiktok: { label: "TikTok", max: 4000, fold: 100, recTags: 5 },
  linkedin: { label: "LinkedIn", max: 3000, fold: 210, recTags: 5 },
  x: { label: "X / Twitter", max: 280, recTags: 2 },
  fb: { label: "Facebook", max: 63206, rec: 500, fold: 240 },
  wa: { label: "WhatsApp (pesan / Channel)", max: 65536, rec: 1000 },
  yt_title: { label: "YouTube: judul", max: 100, rec: 70, short: true },
  yt_desc: { label: "YouTube: deskripsi", max: 5000, fold: 157, tags: 15 },
  push_title: { label: "Push notif: judul", max: 50, rec: 40, short: true },
  push_body: { label: "Push notif: isi", max: 150, rec: 110, short: true },
  inapp_title: { label: "Banner in-app: judul", max: 40, short: true },
  inapp_body: { label: "Banner in-app: isi", max: 100, short: true },
  email_subject: { label: "Email: subject", max: 45, short: true },
  email_pre: { label: "Email: preheader", max: 90, short: true },
  // What's New di aplikasi: belum ada batas resmi dari tim aplikasi, angka ini batas wajar (teks informasi fitur, tanpa disclaimer)
  wn_title: { label: "What's New: judul fitur", max: 60, short: true },
  wn_short: { label: "What's New: deskripsi singkat", max: 150, rec: 120, short: true },
  wn_long: { label: "What's New: deskripsi lengkap", max: 1500, rec: 800, short: true },
  wn_manual: { label: "What's New: manual", max: 3000, short: true },
  artikel: { label: "Artikel / email", max: 100000 },
};

/** Aturan teks. long = hanya untuk teks panjang (bukan platform short). ref = acuan pasal; ad = hanya berlaku untuk iklan
 *  (konten edukasi tanpa ajakan merek, manfaat, atau data produk dikecualikan, PADK 37 Lampiran I II.C.5).
 *  near = hanya ditandai bila kata produk ada dalam ±40 karakter; skipIn = lewati bila sudah di dalam temuan aturan itu;
 *  need = aturan hanya dicek bila teks memuat pola ini; strip = bagian yang diabaikan (diganti spasi supaya posisi tetap). */
export const RULES = [
  { id: "janji", level: "error", ref: "PADK 37 II.C.1.e.2", ad: false, msg: "Menjanjikan keuntungan atau menyebut tanpa risiko. Kata eksesif seperti ini dilarang untuk produk investasi.",
    re: /\b(?<!\b(?:bukan|tidak|tanpa)\s+)(?:pasti|dijamin|terjamin|garansi|jaminan)\s+(?:untung|cuan|profit|naik|aman|balik modal|return|imbal hasil|keuntungan)\b|\b(?:tanpa|bebas|nol|zero)\s+risiko\b|\btidak\s+mengandung\s+risiko\b|\banti[- ]?rugi\b|\btidak\s+(?:akan\s+)?(?:pernah\s+)?rugi\b|\b100\s?%\s+(?:aman|untung|cuan)\b|\bcuan\s+(?:pasti|terus|tiap hari|setiap hari)\b|\bpasti\s+(?:cuan|untung|profit)\b/gi },
  { id: "aman", level: "info", ref: "PADK 37 II.C.1.e.2", ad: false, msg: "PADK 37 menyebut \"aman\" sebagai kata eksesif bila tanpa penjelasan. Jelaskan maksudnya (mis. dana tersimpan di kustodian) atau ganti kata.",
    re: /\baman\b/gi, near: /reksa ?dana|saham|obligasi|sukuk|\bETF\b|\bSBN\b|investasi/i, skipIn: "janji" },
  // code: kode 4 huruf terakhir di temuan dicek ke stop (bukan kode saham) dan opts.allow (kode produk sendiri, mis. ETF)
  { id: "ajakan", level: "error", ref: "Aturan internal", ad: false, msg: "Ajakan transaksi saham tertentu atau target harga. Ini hanya boleh dari analis berizin, bukan konten marketing.",
    re: /\b(?:[Bb]eli|[Jj]ual|[Tt]ahan|[Aa]kumulasi|[Bb]orong|[Ss]erok|[Hh]ajar|[Bb]uy|[Ss]ell|[Hh]old|[Ee]ntry|[Aa]verage [Dd]own)\b[^.!?\n]{0,25}?\b[A-Z]{4}\b|\b[Tt]arget [Hh]arga\b|\b[Rr]ekomendasi\s+(?:beli|jual|saham)\b|\b(?:TP|SL)\s*:?\s*\d/g,
    code: true, stop: ["IHSG", "KISI", "BUMN", "ISSI", "KSEI", "NPWP", "SBSN", "IPOT"] },
  { id: "superlatif", level: "warn", ref: "PADK 37 II.C.1.b.1", ad: true, msg: "Kata superlatif. Hanya boleh bila disertai bukti dari lembaga independen dan periode penilaiannya; selain itu ganti kata.",
    re: /\b(?:terbaik|nomor\s*1|no\.?\s*1|nomor satu|satu-satunya|top(?![\s-]*(?:up|gainers?|losers?)\b)|paling\s+(?!lambat|sedikit|banyak|lama|tidak|kurang|minimal|maksimal|penting)\w+|termurah|tertinggi|teraman|terbesar|terlengkap|termudah|tercepat|terdepan|terkuat)\b/gi },
  { id: "fomo", level: "warn", ref: "POJK 22 Ps. 32(1)", ad: false, msg: "Bahasa mendesak atau berlebihan berpotensi menyesatkan. Hindari menekan orang untuk berinvestasi.",
    re: /\b(?:kesempatan terakhir|jangan sampai ketinggalan|buruan|cepetan|sebelum terlambat|langsung kaya|kaya mendadak|cepat kaya|auto cuan|to the moon|cuan maksimal)\b/gi },
  { id: "kinerja", level: "warn", ref: "PADK 37 II.C.1.b.2", ad: true, long: true, msg: "Menyebut angka kinerja/imbal hasil. Tambahkan penafian: \"Kinerja masa lalu tidak mengindikasikan kinerja masa depan.\"",
    re: /\b(?:imbal hasil|return|kinerja|yield)\b[^.!?\n]{0,40}?\d+(?:[.,]\d+)?\s?%|\d+(?:[.,]\d+)?\s?%[^.!?\n]{0,30}?\b(?:setahun|per tahun|p\.a\.?|ytd|1 tahun|sebulan)\b/gi,
    unless: /kinerja masa lalu|tidak mencerminkan|tidak mengindikasikan|tidak menjamin/i, once: true },
  { id: "snk", level: "warn", ref: "PADK 37 II.C.1.a.10–11", ad: true, msg: "Menyebut promo/hadiah tanpa syarat & ketentuan. Sebutkan S&K (syarat ikut, masa berlaku, jumlah hadiah) beserta link/QR rinciannya.",
    re: /\b(?:cashback|hadiah|bonus|voucher|diskon|undian|giveaway)\b/gi, unless: /S\s?&\s?K|syarat\s+(?:dan|&)\s+ketentuan|ketentuan berlaku/i, once: true },
  { id: "rujukan", level: "warn", ref: "PADK 37 II.C.1.a.9, d.1", ad: true, msg: "\"S&K berlaku\" atau tanda * perlu rujukan spesifik: link lengkap di caption atau QR.",
    re: /S\s?&\s?K|syarat\s+(?:dan|&)\s+ketentuan|ketentuan berlaku|\*/gi, strip: /\*[^*\n]+\*/g, unless: /https?:\/\/|www\.|\b[\w-]+\.(?:co\.id|id|com|ly)\b|\bQR\b/i, once: true },
  { id: "gratis", level: "warn", ref: "PADK 37 II.C.1.e.1", ad: true, msg: "\"Gratis\" hanya boleh bila didapat tanpa syarat atau biaya apa pun. Kalau ada syarat, sebut sebagai hadiah beserta S&K-nya.",
    re: /\b(?:gratis|free(?!\s*float))\b/gi, once: true },
  { id: "persediaan", level: "error", ref: "PADK 37 II.C.1.a.11", ad: true, msg: "Iklan hadiah dilarang memakai \"selama persediaan masih ada\" atau kata yang bermakna sama. Sebutkan jumlah hadiah yang disediakan.",
    re: /selama persediaan masih ada|persediaan terbatas|kuota terbatas|stok terbatas/gi, need: /hadiah|undian|giveaway|cashback|voucher|bonus|merchandise|gratis|promo/i },
  { id: "risiko", level: "info", ref: "PADK 37 II.C.1.c", ad: false, long: true, msg: "Membahas produk investasi tanpa pengingat risiko singkat (mis. \"Investasi mengandung risiko\").",
    re: /\b(?:reksa ?dana|saham|obligasi|sukuk|ETF|waran|SBN|SBR|ORI)\b/gi, unless: /risiko/i, once: true },
  { id: "teriak", level: "info", ref: "POJK 22 Ps. 32(1)", ad: false, msg: "Tanda seru berderet atau huruf kapital semua. Terkesan berteriak.",
    re: /!{2,}|\b[A-Z]{3,}(?:\s+[A-Z]{3,}){3,}\b/g, once: true },
];

const HASHTAG = /(?:^|\s)#[\p{L}\p{N}_]+/gu;

/**
 * Cek satu teks. opts: platform (kunci PLATFORMS, bawaan "ig"), glossary [{bad, good, note}] (kata yang harus diganti), allow (kode produk sendiri, mis. ["XKMS"]),
 * license (true = teks panjang wajib menyebut izin OJK; bawaan true).
 * Hasil: { len, max, rec, fold, tags, preview, issues: [{ level, id, msg, match, at, ref, ad }] } urut dari error.
 */
export function checkCopy(text, opts) {
  opts = opts || {};
  const P = PLATFORMS[opts.platform] || PLATFORMS.ig, allow = (opts.allow || []).map((c) => String(c).toUpperCase());
  const t = String(text || ""), len = Array.from(t).length, issues = [];
  const add = (level, id, msg, match, at, ref, ad) => issues.push({ level, id, msg, match: match || "", at: at == null ? -1 : at, ref: ref || "", ad: !!ad });
  for (const r of RULES) {
    if (r.long && P.short) continue;
    if (r.unless && r.unless.test(t)) continue;
    if (r.need && !r.need.test(t)) continue;
    const tt = r.strip ? t.replace(r.strip, (x) => " ".repeat(x.length)) : t;
    r.re.lastIndex = 0;
    let m;
    while ((m = r.re.exec(tt))) {
      const code = r.code && (m[0].match(/[A-Z]{4}(?![A-Z])/g) || []).pop();
      if (code && (r.stop.includes(code) || allow.includes(code))) continue;
      const at = m.index, end = at + m[0].length;
      if (r.near && !r.near.test(t.slice(Math.max(0, at - 40), end + 40))) continue;
      if (r.skipIn && issues.some((i) => i.id === r.skipIn && i.at <= at && i.at + i.match.length >= end)) continue;
      add(r.level, r.id, r.msg, m[0].trim(), at, r.ref, r.ad);
      if (r.once || !r.re.global) break;
      if (m[0] === "") r.re.lastIndex++;
    }
  }
  for (const g of opts.glossary || []) {
    const bad = String((g && g.bad) || "").trim();
    if (!bad) continue;
    const re = new RegExp("(^|[^\\p{L}\\p{N}])(" + bad.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")(?=$|[^\\p{L}\\p{N}])", "giu");
    let m;
    while ((m = re.exec(t))) {
      // kata yang sudah persis sama dengan bentuk benar, dan tagar (#reksadana: tagar memang tanpa spasi), tidak ditandai
      if ((g.good && m[2] === g.good) || m[1] === "#") continue;
      add("warn", "glosarium", g.good ? `Tulis "${g.good}", bukan "${m[2]}".` + (g.note ? " " + g.note : "") : `Hindari kata "${m[2]}".` + (g.note ? " " + g.note : ""), m[2], m.index + m[1].length, "Panduan gaya");
    }
  }
  const tags = (t.match(HASHTAG) || []).length;
  if (len > P.max) add("error", "panjang", `Terlalu panjang: ${len} dari batas ${P.max} karakter.`, "", -1, "Batas platform");
  else if (P.rec && len > P.rec) add("info", "panjang", `Lebih dari panjang yang disarankan (${P.rec} karakter).`, "", -1, "Batas platform");
  if (P.tags && tags > P.tags) add("error", "hashtag", `Hashtag ${tags}, batasnya ${P.tags}.`, "", -1, "Batas platform");
  else if (P.recTags && tags > P.recTags) add("info", "hashtag", `Hashtag ${tags}. Disarankan maks. ${P.recTags} yang relevan.`, "", -1, "Batas platform");
  // PADK 37 II.C.1.a.4–5 & 7: "berizin dan diawasi oleh Otoritas Jasa Keuangan" (atau "diawasi oleh ..." bagi yang tidak berizin), ditulis lengkap
  const IZ = "POJK 22 Ps. 35(1); PADK 37 II.C.1.a.4–5";
  if (!P.short && opts.license !== false && len > 200 && !/(?:berizin\s+dan\s+)?diawasi\s+oleh\s+Otoritas\s+Jasa\s+Keuangan/i.test(t)) {
    if (/OJK|Otoritas Jasa Keuangan/i.test(t)) add("info", "izin", "Tulis kalimat izin lengkap seperti di PADK 37: \"[nama perusahaan] berizin dan diawasi oleh Otoritas Jasa Keuangan\".", "", -1, IZ, true);
    else add("warn", "izin", "Belum ada kalimat \"[nama perusahaan] berizin dan diawasi oleh Otoritas Jasa Keuangan\" (boleh di caption, di gambar, atau voice over).", "", -1, IZ, true);
  }
  const rank = { error: 0, warn: 1, info: 2 };
  issues.sort((a, b) => rank[a.level] - rank[b.level] || a.at - b.at);
  return { len, max: P.max, rec: P.rec || 0, fold: P.fold || 0, tags, preview: P.fold ? Array.from(t).slice(0, P.fold).join("") : "", issues };
}

/** Aturan POJK 22/2023 & PADK 37/PADK.08/2025 (Lampiran I II.C & IV) untuk AI pemeriksa konten. id yang sama dengan RULES = aturan yang
 *  sama, supaya temuan AI dan daftar kata bisa digabung (mergeOjk). AI hanya boleh mengutip aturan di daftar ini. */
export const OJK_RULES = [
  { id: "izin", ref: "POJK 22 Ps. 35(1); PADK 37 II.C.1.a.4–5", text: "Setiap iklan mencantumkan nama/logo perusahaan dan kalimat \"[nama perusahaan] berizin dan diawasi oleh Otoritas Jasa Keuangan\" dengan ukuran yang mudah dibaca. Di media sosial boleh di gambar (horizontal), di caption, dan/atau voice over; di video berupa tulisan dengan durasi tayang proporsional dan/atau voice over." },
  { id: "logo_ojk", ref: "POJK 22 Ps. 35(3); PADK 37 II.C.1.a.4", text: "Dilarang mencantumkan logo OJK, atau tulisan yang menyerupai logo/tulisan OJK dari sisi bentuk atau warna." },
  { id: "bahasa", ref: "PADK 37 II.C.1.a.1–3", text: "Bahasa Indonesia yang mudah dimengerti; huruf, simbol, dan diagram terbaca jelas; istilah teknis (mis. p.a., eff) dijelaskan di iklan atau lewat rujukan." },
  { id: "rujukan", ref: "PADK 37 II.C.1.a.9, d.1", text: "Tanda asteris (*) dan \"S&K berlaku\" disertai rujukan spesifik (link lengkap di caption, QR, atau keterangan tindakan untuk hyperlink), terbaca jelas, tidak menyembunyikan kualitas, kinerja, harga, atau syarat promo. Di video, rujukan ditayangkan sepanjang iklan." },
  { id: "snk", ref: "PADK 37 II.C.1.a.10–11", text: "Cashback/pengembalian uang: syarat jelas dan lengkap (kondisi, nilai, jangka waktu, cara mendapatkan). Hadiah: syarat ikut, masa berlaku, jumlah hadiah, jangka waktu, jenis, mekanisme penyerahan, periode undian." },
  { id: "persediaan", ref: "PADK 37 II.C.1.a.11", text: "Iklan hadiah dilarang memakai \"selama persediaan masih ada\", \"kuota terbatas\", atau kata yang bermakna sama." },
  { id: "hadiah", ref: "PADK 37 II.C.1.e.9", text: "Iklan boleh menjanjikan hadiah, tetapi tidak semata-mata menonjolkan hadiah, bonus, atau poin dibanding produknya." },
  { id: "superlatif", ref: "PADK 37 II.C.1.b.1", text: "Tidak memakai kata superlatif (\"paling\", \"nomor satu\", \"satu-satunya\", \"top\", kata \"ter-\" bermakna superlatif) kecuali disertai bukti/sumber lembaga independen dan periode penilaiannya." },
  { id: "kinerja", ref: "PADK 37 II.C.1.b.2", text: "Kinerja historis disertai penafian bahwa kinerja masa lalu tidak mengindikasikan proyeksi kinerja." },
  { id: "riset", ref: "PADK 37 II.C.1.b.3", text: "Data riset tidak dimanipulasi, sumbernya disebut, berumur paling lama 2 tahun, dari sumber independen dan kredibel, bukan data internal." },
  { id: "risiko", ref: "PADK 37 II.C.1.c", text: "Iklan menyampaikan manfaat, biaya, dan risiko produk sesuai kondisi sebenarnya." },
  { id: "janji", ref: "PADK 37 II.C.1.e.2", text: "Tidak memakai kata eksesif tanpa penjelasan yang dapat dipertanggungjawabkan: \"aman\", \"pasti aman\", \"tidak mengandung risiko\", \"bebas risiko\", \"dijamin untung\", dan sejenisnya." },
  { id: "gratis", ref: "PADK 37 II.C.1.e.1", text: "\"Gratis\"/\"free\" hanya bila didapat tanpa upaya atau biaya tambahan apa pun; kalau ada syarat (bayar, isi data, beli dulu), namanya hadiah." },
  { id: "penjaminan", ref: "PADK 37 II.C.1.e.3", text: "Cantumkan penafian bila ada risiko tertentu yang dikecualikan dari hal yang dijaminkan." },
  { id: "testimoni", ref: "PADK 37 II.C.1.e.4", text: "Testimoni/anjuran konsumen, tokoh, atau selebritas wajar, jujur, bisa dibuktikan, tidak direkayasa; testimoni hasil kerja sama di akun pribadi diberi keterangan \"promosi berbayar\"." },
  { id: "multiproduk", ref: "PADK 37 II.C.1.e.6", text: "Iklan beberapa produk sekaligus menjelaskan manfaat, risiko, persyaratan, dan biaya masing-masing produk." },
  { id: "uang", ref: "PADK 37 II.C.1.e.7", text: "Tampilan uang wajar (tidak memuja atau melecehkan), tidak memicu cara tidak sah, bertanda \"spesimen\" yang terlihat jelas." },
  { id: "kompetitor", ref: "PADK 37 II.C.1.e.8", text: "Tidak merendahkan produk, industri, atau pihak lain, dan tidak meniru iklan perusahaan lain." },
  { id: "pihak_ketiga", ref: "PADK 37 II.C.1.a.8, II.C.4, IV.3.a", text: "Iklan bersama pihak ketiga (KOL, partner) tetap memuat kalimat izin; pihak ketiga menyebut identitas dan kaitannya dengan perusahaan; penempatan produk di kegiatan pihak ketiga diberi keterangan bahwa itu iklan." },
  { id: "fomo", ref: "POJK 22 Ps. 32(1)", text: "Informasi jelas, akurat, jujur, dan tidak berpotensi menyesatkan; tidak menekan orang dengan bahasa mendesak atau berlebihan." },
  { id: "produk_izin", ref: "POJK 22 Ps. 36(2)", text: "Dilarang menawarkan produk yang tidak memiliki izin." },
  { id: "benturan", ref: "POJK 22 Ps. 40(1)", text: "Benturan kepentingan dalam penawaran wajib disampaikan." },
  { id: "ajakan", ref: "Aturan internal", text: "Konten marketing tidak mengajak beli/jual saham tertentu, tidak menulis target harga atau rekomendasi (hanya analis berizin)." },
];

/**
 * Gabungkan temuan daftar kata (checkCopy().issues) dengan hasil AI ({type, izin, findings:[{rule, level, ref, where, quote, why, fix}]}, atau null).
 * Putusan AI dipegang: konten edukasi menyembunyikan aturan iklan (ad), izin di gambar/voice over menyembunyikan peringatan izin dari caption,
 * dan temuan kembar di caption (rule sama) memakai versi AI karena membawa kalimat pengganti. Hasil: { list, hidden } urut error -> warn -> info.
 */
export function mergeOjk(local, ai) {
  const rank = { error: 0, warn: 1, info: 2 }, list = [], hidden = [];
  const onCaption = ai ? (ai.findings || []).filter((f) => f.where === "Caption") : [], low = (x) => String(x || "").toLowerCase();
  // temuan berkutipan disembunyikan hanya bila AI membahas kutipan yang sama; aturan "belum ada X" (tanpa kutipan) cukup aturan yang sama
  const dup = (i) => onCaption.some((f) => f.rule === (i.id === "aman" ? "janji" : i.id) && (!i.match || (f.quote && (low(f.quote).includes(low(i.match)) || low(i.match).includes(low(f.quote))))));
  for (const i of local || []) {
    const it = { src: "lokal", level: i.level, ref: i.ref || "", where: "Caption", msg: i.msg, quote: i.match || "", fix: "", at: i.at, match: i.match || "" };
    const hide = !!ai && ((ai.type === "edukasi" && i.ad) || (i.id === "izin" && (ai.izin === "gambar" || ai.izin === "voice over")) || dup(i));
    (hide ? hidden : list).push(it);
  }
  for (const f of ai ? ai.findings || [] : []) list.push({ src: "ai", level: f.level, ref: f.ref || "", where: f.where || "", msg: f.why || "", quote: f.quote || "", fix: f.fix || "", at: -1, match: "" });
  list.sort((a, b) => rank[a.level] - rank[b.level] || (a.src === b.src ? 0 : a.src === "lokal" ? -1 : 1));
  return { list, hidden };
}

/** Tag <script> yang mengisi window.Compliance = { check, merge, PLATFORMS, RULES } di browser. */
export function complianceScript() {
  const rules = "[" + RULES.map((r) => "{" + Object.entries(r).map(([k, v]) => JSON.stringify(k) + ":" + (v instanceof RegExp ? v.toString() : JSON.stringify(v))).join(",") + "}").join(",") + "]";
  // __name: helper yang disisipkan wrangler (keepNames) ke dalam fungsi saat bundling; ikut terbawa oleh toString(), jadi disediakan di sini
  const src = `(function(){var __name=function(f){return f};var PLATFORMS=${JSON.stringify(PLATFORMS)};var RULES=${rules};var HASHTAG=${HASHTAG.toString()};${checkCopy.toString()}${mergeOjk.toString()}window.Compliance={check:checkCopy,merge:mergeOjk,PLATFORMS:PLATFORMS,RULES:RULES};})();`;
  return `<script>${src.replace(/<\/script/gi, "<\\/script")}</script>`;
}

/** Ringkasan aturan untuk prompt AI, supaya tulisan AI sudah patuh sejak awal (POJK 22/2023 & PADK 37/PADK.08/2025). */
export const RULES_PROMPT = [
  "Aturan kepatuhan (wajib, POJK 22/2023 & PADK 37/PADK.08/2025):",
  "- Jangan menjanjikan keuntungan atau memakai kata eksesif (pasti untung, dijamin, aman, bebas/tanpa risiko).",
  "- Jangan mengajak beli/jual saham tertentu, jangan menulis target harga atau rekomendasi.",
  "- Kata superlatif (paling, nomor satu, satu-satunya, top, terbaik, ter-) hanya bila ada sumber lembaga independen dan periode penilaiannya; selain itu hindari.",
  "- Hindari bahasa yang menekan (buruan, kesempatan terakhir, auto cuan).",
  "- \"Gratis\" hanya bila tanpa syarat apa pun; kalau ada syarat, sebut hadiah. Promo/hadiah selalu dengan S&K (syarat, masa berlaku, jumlah hadiah) dan link/QR rinciannya. Jangan menulis \"selama persediaan masih ada\" atau \"kuota terbatas\".",
  "- Angka kinerja disertai \"Kinerja masa lalu tidak mengindikasikan kinerja masa depan.\" Data riset menyebut sumber independen (maks. 2 tahun).",
  "- Untuk produk investasi sertakan pengingat singkat bahwa investasi mengandung risiko. Kalimat izin ditulis lengkap: \"... berizin dan diawasi oleh Otoritas Jasa Keuangan\", tanpa logo OJK.",
  "- Endorse atau testimoni hasil kerja sama diberi keterangan \"promosi berbayar\".",
].join("\n");
