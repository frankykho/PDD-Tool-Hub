// Pembaruan otomatis Data Batubara (dijalankan GitHub Actions, .github/workflows/coal-data.yml).
// Membaca DATA di page.html, memperbarui bagian yang sumbernya bisa diambil otomatis, lalu menulis page.html lagi:
//   cuaca kecamatan tambang (API publik BMKG), pasang surut Mahakam (BMKG Samarinda) & Barito (BMKG Maritim),
//   HBA (siaran pers ESDM), harga batubara Australia (Pink Sheet Bank Dunia), katalis ekspor (Google News + AI).
// Tiap sumber berdiri sendiri: yang gagal hanya dilewati (data lamanya tetap) dan dicatat sebagai ::warning::.
//   node apps/coal-data/update.mjs            -> perbarui page.html
//   node apps/coal-data/update.mjs --dry      -> hanya tampilkan ringkasan
import { readFileSync, writeFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ai } from "../../shared/ai.js";

const PAGE = new URL("./page.html", import.meta.url);
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36";
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const BLN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const num = (v, d) => v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d });
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Waktu WIB sekarang, mis. "23 Desember 2026, sekitar 06.00 WIB"
const wibNow = (d = new Date()) => { const w = new Date(d.getTime() + 7 * 36e5); return `${w.getUTCDate()} ${BULAN[w.getUTCMonth()]} ${w.getUTCFullYear()}, sekitar ${String(w.getUTCHours()).padStart(2, "0")}.${String(w.getUTCMinutes()).padStart(2, "0")} WIB`; };
const today = (d = new Date()) => new Date(d.getTime() + 7 * 36e5).toISOString().slice(0, 10);
const tglPendek = ymd => `${+ymd.slice(8, 10)} ${BLN[+ymd.slice(5, 7) - 1]}`;

const run = promisify(execFile);
async function get(url, { tries = 3, as = "text" } = {}) {
  let err;
  for (let i = 0; i < tries; i++) {
    try {
      // curl, bukan fetch: Cloudflare di depan situs BMKG menolak sidik koneksi Node (403) tapi meloloskan curl.
      const { stdout } = await run("curl", ["-sSL", "--fail", "--compressed", "-m", "60", "-A", UA, url], { encoding: "buffer", maxBuffer: 64 << 20 });
      return as === "buf" ? stdout : as === "json" ? JSON.parse(stdout.toString("utf8")) : stdout.toString("utf8");
    } catch (e) { err = e; await sleep(1500 * (i + 1)); }
  }
  throw new Error(`${url}: ${String(err.stderr || err.message).trim().split("\n").pop()}`);
}

// Ambil objek/array JSON yang dimulai di posisi i (pencocokan kurung, sadar string).
export function grab(s, i) {
  const open = s[i], close = open === "[" ? "]" : "}";
  let d = 0, str = false;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (str) { if (c === "\\") j++; else if (c === '"') str = false; continue; }
    if (c === '"') str = true; else if (c === open) d++; else if (c === close && !--d) return JSON.parse(s.slice(i, j + 1));
  }
  throw new Error("JSON tidak lengkap");
}

// ---------- Cuaca kecamatan tambang (BMKG, 3 hari) ----------
// Kode desa (adm4) yang dipakai untuk tiap kecamatan di DATA.cuaca.areas (kunci = kode kecamatan).
export const DESA = {
  "64.08.04": "64.08.04.2001", "64.08.09": "64.08.09.2001", "64.02.12": "64.02.12.2001", "64.02.16": "64.02.16.2001",
  "64.07.09": "64.07.09.2001", "64.01.01": "64.01.01.2009", "64.03.03": "64.03.03.2001", "63.09.03": "63.09.03.2001",
  "63.11.06": "63.11.06.2005", "63.10.04": "63.10.04.2003", "63.10.05": "63.10.05.2001", "16.03.07": "16.03.07.1001",
  "16.04.09": "16.04.09.2010", "62.05.01": "62.05.01.1001", "62.12.03": "62.12.03.2001",
};
const lv = w => /lebat|petir/i.test(w) ? 3 : /sedang/i.test(w) ? 2 : /hujan/i.test(w) ? 1 : 0; // sama dengan page.html
// entries BMKG -> { "YYYY-MM-DD": [cuaca terburuk hari itu, suhu min, suhu maks] } (tanggal waktu setempat)
export function dayWeather(entries) {
  const by = {};
  for (const e of entries) (by[e.local_datetime.slice(0, 10)] ||= []).push(e);
  const out = {};
  for (const [d, es] of Object.entries(by)) {
    const top = Math.max(...es.map(e => lv(e.weather_desc)));
    const cand = es.filter(e => lv(e.weather_desc) === top).map(e => e.weather_desc);
    const desc = cand.sort((a, b) => cand.filter(x => x === b).length - cand.filter(x => x === a).length)[0];
    out[d] = [desc, Math.min(...es.map(e => e.t)), Math.max(...es.map(e => e.t))];
  }
  return out;
}
async function cuaca(D) {
  const C = D.cuaca, per = [];
  for (const a of C.areas) {
    const code = DESA[a.kode];
    if (!code) throw new Error(`kode desa untuk ${a.kec} belum ada`);
    const j = await get(`https://www.bmkg.go.id/publik/cuaca/${code}`, { as: "json" });
    per.push(dayWeather(j.data[0].cuaca.flat()));
    await sleep(1100); // batas BMKG 60 permintaan per menit
  }
  const days = [...new Set(per.flatMap(Object.keys))].sort();
  C.areas.forEach((a, i) => { a.w = days.map(d => per[i][d] || ["Tidak ada data", "?", "?"]); });
  C.days = days; C.asOf = today(); C.taken = wibNow();
  return `${days.length} hari, ${C.areas.length} kecamatan`;
}

// ---------- Mahakam (BMKG Samarinda, halaman Next.js) ----------
const ARAH = { N: "utara", NE: "timur laut", E: "timur", SE: "tenggara", S: "selatan", SW: "barat daya", W: "barat", NW: "barat laut" };
export function parseMahakam(html) {
  const s = html.replace(/\\"/g, '"');
  const ti = s.indexOf('"tideData":[');
  if (ti < 0) throw new Error("tideData tidak ditemukan");
  const raw = grab(s, ti + 11).map(q => [q.t.slice(0, 16), +q.est]).filter(q => !isNaN(q[1]));
  const tide = raw.filter(q => q[0].slice(14, 16) === "00");
  const days = [...new Set(raw.map(q => q[0].slice(0, 10)))].map(d => {
    const r = raw.filter(q => q[0].startsWith(d)), hi = r.reduce((a, b) => b[1] > a[1] ? b : a), lo = r.reduce((a, b) => b[1] < a[1] ? b : a);
    const f = q => `${num(q[1], 2)} m (${q[0].slice(11).replace(":", ".")})`;
    return [tglPendek(d), f(hi), f(lo)];
  });
  const pts = new Map();
  for (const m of s.matchAll(/\{"id":"[^"]*","bmkgId"/g)) {
    try { const p = grab(s, m.index); if (p.name && !pts.has(p.name)) pts.set(p.name, p); } catch {}
  }
  // Status Aman/Waspada hanya ada di HTML: label status muncul tepat setelah nama titiknya.
  const status = {}, html2 = html.replace(/<[^>]+>/g, "|");
  for (const m of html2.matchAll(/\|(Aman|Waspada|Siaga|Bahaya)\|/g)) {
    const before = html2.slice(Math.max(0, m.index - 4000), m.index).split("|").map(x => x.trim()).filter(Boolean);
    const name = [...before].reverse().find(x => pts.has(x));
    if (name && !status[name]) status[name] = m[1];
  }
  const points = [...pts.values()].map(p => [p.name, status[p.name] || "–", p.weather || "–",
    p.windSpeed != null ? `${num(+p.windSpeed, 1).replace(/,0$/, "")} km/jam dari ${ARAH[p.windDir] || p.windDir}` : "–",
    p.temp != null ? `${p.temp} °C` : "–", p.humidity != null ? `${p.humidity}%` : "–"]);
  const w = points.filter(p => p[1] !== "Aman" && p[1] !== "–");
  const facts = [[`Status ${points.length} titik pantau`, `${points.length - w.length} aman, ${w.length} waspada`,
    w.length ? `Waspada: ${w.map(p => `${p[0]} (${p[2].toLowerCase()})`).join(", ")}` : "Semua titik berstatus aman"]];
  if (!tide.length || !points.length) throw new Error("data pasang surut atau titik pantau kosong");
  return { tide, days, points, facts, pointsTitle: `Kondisi di ${points.length} titik sepanjang Mahakam` };
}

// ---------- Barito (BMKG Maritim, halaman Nuxt) ----------
export function nuxtFind(html, key) {
  const a = JSON.parse(html.match(/<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)[1]);
  const memo = new Map();
  const hyd = i => {
    if (typeof i !== "number" || i < 0) return undefined;
    if (memo.has(i)) return memo.get(i);
    const v = a[i];
    if (Array.isArray(v)) {
      if (typeof v[0] === "string" && /^(ShallowReactive|Reactive|Ref|ShallowRef|EmptyRef|EmptyShallowRef|Date|Set|Map|NuxtError)$/.test(v[0])) {
        const r = v[0] === "Date" ? v[1] : /^Empty/.test(v[0]) ? undefined : hyd(v[1]); memo.set(i, r); return r;
      }
      const r = []; memo.set(i, r); v.forEach(x => r.push(hyd(x))); return r;
    }
    if (v && typeof v === "object") { const r = {}; memo.set(i, r); for (const k in v) r[k] = hyd(v[k]); return r; }
    memo.set(i, v); return v;
  };
  const find = (o, d = 0) => { if (!o || typeof o !== "object" || d > 10) return; if (key in o) return o[key]; for (const x of Object.values(o)) { const f = find(x, d + 1); if (f) return f; } };
  return find(hyd(0));
}
export function parseBarito(html, now = Date.now()) {
  const f = nuxtFind(html, "forecastData");
  if (!f) throw new Error("forecastData tidak ditemukan");
  const es = [...(f.forecast_day1 || []), ...(f["forecast_day2-4"] || [])].filter(e => e && e.time)
    .map(e => ({ ...e, ms: Date.parse(e.time.replace(" UTC", "Z").replace(" ", "T")) }))
    .map(e => ({ ...e, loc: new Date(e.ms + 7 * 36e5).toISOString().slice(0, 16) }));
  if (!es.length) throw new Error("prakiraan kosong");
  const tide = es.filter(e => typeof e.tides === "number").map(e => [e.loc, e.tides]);
  const sg = v => (v > 0 ? "+" : v < 0 ? "−" : "") + num(Math.abs(v), 2);
  const jam = e => e.loc.slice(11).replace(":", ".");
  const days = [...new Set(es.map(e => e.loc.slice(0, 10)))].map(d => {
    const r = es.filter(e => e.loc.startsWith(d)), t = r.filter(e => typeof e.tides === "number");
    const hi = t.reduce((a, b) => b.tides > a.tides ? b : a, t[0]), lo = t.reduce((a, b) => b.tides < a.tides ? b : a, t[0]);
    return [tglPendek(d), hi ? `${sg(hi.tides)} m (${jam(hi)})` : "–", lo ? `${sg(lo.tides)} m (${jam(lo)})` : "–",
      `${num(Math.max(...r.map(e => +e.wave_height || 0)), 1)} m`, `${Math.max(...r.map(e => +e.wind_gust || 0))} knot`];
  });
  const cur = es.find(e => e.ms >= now - 18e5) || es[es.length - 1];
  const vis = es.filter(e => typeof e.visibility === "number").reduce((a, b) => b.visibility < a.visibility ? b : a, es[0]);
  const facts = [
    [`Cuaca ${tglPendek(cur.loc)} pukul ${jam(cur)}`, cur.weather || "–", `Angin dari ${String(cur.wind_from || "–").toLowerCase()} ${cur.wind_speed} knot dengan hembusan ${cur.wind_gust} knot, gelombang ${num(+cur.wave_height || 0, 1)} m, arus ${num(+cur.current_speed || 0, 1)} knot`],
    ["Jarak pandang terendah", `${vis.visibility} km`, `${tglPendek(vis.loc)} pukul ${jam(vis)}, ${String(vis.weather || "").toLowerCase()}`],
  ];
  return { tide, days, facts };
}
async function sungai(D) {
  const items = D.modul.rivers.items, done = [];
  const mah = items.find(v => /Mahakam/.test(v.name)), bar = items.find(v => /Barito/.test(v.name));
  const errs = [];
  if (mah) try { Object.assign(mah, parseMahakam(await get(mah.url)), { taken: wibNow(), place: "Pasang surut di Terminal Peti Kemas Palaran, Samarinda" }); done.push("Mahakam"); } catch (e) { errs.push("Mahakam: " + e.message); }
  if (bar) try { Object.assign(bar, parseBarito(await get(bar.url)), { taken: wibNow(), place: "Pasang surut di Pelabuhan Muara Sungai Barito, Banjarmasin; per jam di hari pertama, lalu tiap 3 jam" }); done.push("Barito"); } catch (e) { errs.push("Barito: " + e.message); }
  if (done.length) D.modul.rivers.asOf = today();
  if (errs.length) warn(errs.join("; "));
  if (!done.length) throw new Error("kedua sungai gagal");
  return done.join(", ");
}

// ---------- HBA (siaran pers ESDM) ----------
const toNum = s => +s.replace(/\./g, "").replace(",", ".");
export function parseHba(text) {
  const t = text.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const p = t.match(/periode (pertama|kedua) (Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember) (\d{4})/i);
  if (!p) return null;
  const v = re => { const m = t.match(re); return m ? toNum(m[1]) : null; };
  const val = {
    "HBA 6.322": v(/HBA \(6\.322[^)]*\)\s*:?\s*USD\s?([\d.,]+)/i),
    "HBA I 5.300": v(/HBA I \(5\.300[^)]*\)\s*:?\s*USD\s?([\d.,]+)/i),
    "HBA II 4.100": v(/HBA II \(4\.100[^)]*\)\s*:?\s*USD\s?([\d.,]+)/i),
    "HBA III 3.400": v(/HBA III \(3\.400[^)]*\)\s*:?\s*USD\s?([\d.,]+)/i),
  };
  if (val["HBA 6.322"] == null) return null;
  const mi = BULAN.findIndex(b => b.toLowerCase() === p[2].toLowerCase());
  return { label: `${BLN[mi]} ${/pertama/i.test(p[1]) ? "I" : "II"} ${p[3]}`, key: +p[3] * 24 + mi * 2 + (/pertama/i.test(p[1]) ? 0 : 1), val };
}
const periodKey = l => { const [b, h, y] = l.split(" "); return +y * 24 + BLN.indexOf(b) * 2 + (h === "I" ? 0 : 1); };
export function addHba(M, r, keep = 24) {
  let i = M.periods.indexOf(r.label);
  const latestBefore = M.periods[M.periods.length - 1];
  if (i < 0) {
    i = M.periods.findIndex(l => periodKey(l) > r.key); if (i < 0) i = M.periods.length;
    M.periods.splice(i, 0, r.label);
    for (const k of Object.keys(M.hba)) M.hba[k].splice(i, 0, null);
  }
  let changed = false;
  for (const [k, v] of Object.entries(r.val)) if (v != null && M.hba[k] && M.hba[k][i] !== v) { M.hba[k][i] = v; changed = true; }
  const cut = M.periods.length - keep; // grafik tetap 24 periode terakhir
  if (cut > 0) { M.periods.splice(0, cut); for (const k of Object.keys(M.hba)) M.hba[k].splice(0, cut); }
  M.derived = M.derived.filter(l => M.periods.includes(l));
  const newest = M.periods[M.periods.length - 1];
  if (newest === r.label && newest !== latestBefore) {
    const a = M.hba["HBA 6.322"], prev = a.slice(0, -1).filter(x => x != null).pop(), v = a[a.length - 1];
    const [b, h, y] = r.label.split(" "), nama = `${BULAN[BLN.indexOf(b)]} ${y} periode ${h === "I" ? "pertama" : "kedua"}`;
    M.headline = `HBA ${nama} US$${num(v, 2)} per ton` + (prev ? `, ${v >= prev ? "naik" : "turun"} ${num(Math.abs(v / prev - 1) * 100, 1)}% dari periode sebelumnya` : "");
  }
  return changed;
}
async function hba(D) {
  const M = D.pasar, list = await get("https://www.esdm.go.id/id/media-center/arsip-berita");
  const links = [...new Set([...list.matchAll(/<a [^>]*title="HBA [^"]*"[^>]*href="([^"]+)"/gi)].map(m => m[1]))].slice(0, 3);
  if (!links.length) throw new Error("tidak ada berita HBA di halaman pertama arsip berita ESDM");
  const done = [];
  for (const l of links.reverse()) {
    const r = parseHba(await get(new URL(l, "https://www.esdm.go.id").href));
    if (r && addHba(M, r)) done.push(r.label);
  }
  if (done.length) log(D, `HBA ${done.join(" dan ")} dari siaran pers Kementerian ESDM.`);
  return done.length ? done.join(", ") : "tidak ada periode baru";
}

// ---------- Batubara Australia (Pink Sheet Bank Dunia, xlsx) ----------
export function unzip(b) { // pembaca zip minimal: { nama: Buffer }
  let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("bukan berkas zip");
  const n = b.readUInt16LE(e + 10), out = {}; let p = b.readUInt32LE(e + 16);
  for (let i = 0; i < n; i++) {
    const m = b.readUInt16LE(p + 10), cs = b.readUInt32LE(p + 20), fl = b.readUInt16LE(p + 28), xl = b.readUInt16LE(p + 30), cl = b.readUInt16LE(p + 32), off = b.readUInt32LE(p + 42);
    const name = b.toString("utf8", p + 46, p + 46 + fl), d = off + 30 + b.readUInt16LE(off + 26) + b.readUInt16LE(off + 28);
    out[name] = m === 8 ? inflateRawSync(b.subarray(d, d + cs)) : b.subarray(d, d + cs); p += 46 + fl + xl + cl;
  }
  return out;
}
// -> [["2026M11", 146.4], ...] dari lembar "Monthly Prices", kolom "Coal, Australian"
export function australia(xlsx) {
  const z = unzip(xlsx), str = k => z[k].toString("utf8");
  const ss = [...str("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => [...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(x => x[1]).join(""));
  const rid = str("xl/workbook.xml").match(/<sheet name="Monthly Prices"[^>]*r:id="([^"]+)"/)[1];
  const rel = str("xl/_rels/workbook.xml.rels").match(new RegExp(`<Relationship [^>]*Id="${rid}"[^>]*>`))[0].match(/Target="([^"]+)"/)[1];
  const rows = [...str("xl/" + rel.replace(/^\/?xl\//, "")).matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)].map(r => Object.fromEntries(
    [...r[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(c => { const v = (c[3] || "").match(/<v>([^<]*)<\/v>/); const x = v ? v[1] : ""; return [c[1], /t="s"/.test(c[2]) ? ss[+x] : x]; })));
  const h = rows.find(r => Object.values(r).some(v => /^Coal, Australian/.test(v)));
  const col = Object.entries(h).find(([, v]) => /^Coal, Australian/.test(v))[0];
  return rows.filter(r => /^\d{4}M\d{2}$/.test(r.A) && r[col] && !isNaN(+r[col])).map(r => [r.A, Math.round(+r[col] * 10) / 10]);
}
async function bankDunia(D) {
  const M = D.pasar, page = await get("https://www.worldbank.org/en/research/commodity-markets");
  const url = page.match(/https:\/\/[^"']*CMO-Historical-Data-Monthly\.xlsx/)?.[0];
  if (!url) throw new Error("tautan CMO-Historical-Data-Monthly.xlsx tidak ditemukan");
  const rows = australia(await get(url, { as: "buf" })).slice(-6);
  const bulanan = new RegExp(`^(${BULAN.join("|")}) \\d{4}$`);
  const old = M.australia.filter(a => !bulanan.test(a[0]));
  const nu = rows.map(([k, v]) => [`${BULAN[+k.slice(5) - 1]} ${k.slice(0, 4)}`, v]);
  const before = JSON.stringify(M.australia);
  M.australia = [...old, ...nu];
  const last = nu[nu.length - 1], fig = M.figs.find(f => /Australia/.test(f[1]));
  if (fig) { fig[0] = `US$${num(last[1], 1)}`; fig[1] = `batubara Australia, rata-rata ${last[0]} (Bank Dunia)`; }
  if (before === JSON.stringify(M.australia)) return "tidak ada bulan baru";
  log(D, `Harga batubara Australia sampai ${last[0]} dari Pink Sheet Bank Dunia.`);
  return last[0];
}

// ---------- Katalis ekspor (Google News + AI) ----------
export function rss(xml) {
  const dec = s => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
    const g = t => dec((m[1].match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)) || [, ""])[1]);
    const src = g("source");
    return { title: g("title").replace(new RegExp(` - ${src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), ""), src, url: g("link"), date: new Date(g("pubDate")).toISOString().slice(0, 10) };
  }).filter(x => x.title && /^https:/.test(x.url));
}
export async function katalis(D, { aiFn = ai, xml } = {}) {
  const env = { GEMINI_API_KEY: process.env.GEMINI_API_KEY, GROQ_API_KEY: process.env.GROQ_API_KEY };
  if (aiFn === ai && !env.GEMINI_API_KEY && !env.GROQ_API_KEY) throw new Error("GEMINI_API_KEY / GROQ_API_KEY belum dipasang");
  const K = D.katalis;
  const q = encodeURIComponent("batubara (ekspor OR HBA OR China OR India OR RKAB OR royalti) when:7d");
  const seen = new Set(K.items.map(x => x.url));
  const news = rss(xml ?? await get(`https://news.google.com/rss/search?q=${q}&hl=id&gl=ID&ceid=ID:id`)).filter(x => !seen.has(x.url)).slice(0, 40);
  if (!news.length) return "tidak ada berita baru";
  const topics = [...new Set(K.items.map(x => x.topic))];
  const sys = "Anda editor riset komoditas. Pilih berita yang benar-benar menggerakkan volume atau harga EKSPOR batubara Indonesia. Jawab HANYA JSON array, tanpa teks lain.";
  const user = `Katalis yang sudah ada (jangan diulang, termasuk berita lain dengan isi sama):\n${K.items.map(x => "- " + x.title).join("\n")}\n\nBerita baru (nomor. judul | sumber | tanggal):\n${news.map((x, i) => `${i}. ${x.title} | ${x.src} | ${x.date}`).join("\n")}\n\nPilih paling banyak 4 berita terpenting yang isinya belum ada. Untuk tiap berita keluarkan objek {"i": nomor, "title": judul ringkas netral bahasa Indonesia maks 90 karakter, "detail": 1-2 kalimat: apa yang terjadi menurut judul dan kenapa penting bagi ekspor; JANGAN menambah angka atau fakta yang tidak ada di judul, "topic": salah satu dari ${JSON.stringify(topics)} atau satu kata baru bila tidak cocok, "volume": "naik"|"turun"|"belum jelas", "price": "naik"|"turun"|"belum jelas"}. Bila tidak ada yang layak, jawab [].`;
  const { text, model } = await aiFn(env, sys, user, 1500);
  const picks = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
  const ok = v => ["naik", "turun", "belum jelas"].includes(v) ? v : "belum jelas";
  const add = picks.filter(p => news[p.i] && p.title && p.detail).slice(0, 4).map(p => ({
    date: news[p.i].date, title: String(p.title).slice(0, 120), detail: String(p.detail).slice(0, 400), topic: String(p.topic || "Lainnya").slice(0, 30),
    volume: ok(p.volume), price: ok(p.price), src: `${news[p.i].src} (ringkasan AI)`, url: news[p.i].url,
  }));
  if (!add.length) return `tidak ada berita yang layak (${model})`;
  K.items = [...add, ...K.items].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12);
  K.asOf = today();
  log(D, `Katalis ekspor: ${add.length} berita baru diringkas AI.`);
  return `${add.length} berita (${model})`;
}

// ---------- Jalankan ----------
const warn = m => console.log(`::warning::${m}`);
const log = (D, t) => { D.pasar.log = [[today(), t], ...D.pasar.log].slice(0, 30); };
export function readData(html) {
  const a = html.indexOf("<script>const DATA="), b = html.indexOf("</script>", a);
  if (a < 0 || b < 0) throw new Error("DATA tidak ditemukan di page.html");
  return { D: JSON.parse(html.slice(a + 19, b)), a, b };
}
export const writeData = (html, { a, b }, D) => html.slice(0, a + 19) + JSON.stringify(D).replace(/</g, "\\u003c") + html.slice(b);

if (/update\.mjs$/.test(process.argv[1] || "")) {
  const html = readFileSync(PAGE, "utf8"), pos = readData(html), D = pos.D, before = JSON.stringify(D);
  for (const [name, fn] of [["Cuaca tambang", cuaca], ["Pasang surut", sungai], ["HBA", hba], ["Bank Dunia", bankDunia], ["Katalis", katalis]]) {
    try { console.log(`${name}: ${await fn(D)}`); } catch (e) { warn(`${name} gagal: ${e.message}`); }
  }
  if (JSON.stringify(D) === before) { console.log("Tidak ada perubahan."); process.exit(0); }
  D.pasar.updated = today();
  if (process.argv.includes("--dry")) console.log("--dry: page.html tidak ditulis.");
  else { writeFileSync(PAGE, writeData(html, pos, D)); console.log("page.html diperbarui."); }
}
