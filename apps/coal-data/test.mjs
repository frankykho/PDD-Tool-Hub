// Cek Data Batubara: login lewat Tool Hub, halaman hanya di dalam hub, data halaman utuh.
// Jalankan: node apps/coal-data/test.mjs   (Node 22.15+).
import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { webcrypto } from "node:crypto";

registerHooks({
  load(url, ctx, next) {
    if (url.startsWith("file:") && url.endsWith(".html")) return { format: "module", shortCircuit: true, source: "export default " + JSON.stringify(fs.readFileSync(fileURLToPath(url), "utf8")) };
    return next(url, ctx);
  },
});
const { default: worker } = await import("./worker.js");

const SECRET = "s".repeat(40), HUB = "https://hub.acme.test", BASE = "https://coal.acme.test";
const env = { SSO_SECRET: SECRET, HUB_URL: HUB };
const te = new TextEncoder();
const b64 = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function cookie(app = "coal", x = Date.now() + 36e5) {
  const body = b64(te.encode(JSON.stringify({ app, x, e: "a@acme.test", n: "Tim", u: "a", a: "viewer" })));
  const key = await webcrypto.subtle.importKey("raw", te.encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return `hub_coal=${body}.${b64(await webcrypto.subtle.sign("HMAC", key, te.encode(body)))}`;
}
const get = async (path, ck, method = "GET") => worker.fetch(new Request(BASE + path, { method, headers: ck ? { cookie: ck } : {} }), env);

assert.equal((await worker.fetch(new Request(BASE + "/"), { HUB_URL: HUB })).status, 500, "tanpa SSO_SECRET -> belum dikonfigurasi");
const r0 = await get("/");
assert.equal(r0.status, 303, "tanpa login -> ke hub");
assert.match(r0.headers.get("location"), /^https:\/\/hub\.acme\.test\/sso\?app=coal&/);
assert.equal((await get("/", await cookie("product"))).status, 303, "tiket tool lain ditolak");
assert.equal((await get("/", await cookie("coal", Date.now() - 1))).status, 303, "sesi kedaluwarsa ditolak");

const r = await get("/", await cookie());
assert.equal(r.status, 200);
assert.equal(r.headers.get("content-security-policy"), `frame-ancestors 'self' ${HUB}`);
const html = await r.text();
assert.ok(html.includes(`location.replace("${HUB}/#coal")`), "dibuka langsung -> ke tab di hub");
assert.ok(html.includes("toolhub-theme"), "tema ikut hub");
assert.ok(html.includes('<style id="hub-look">') && html.indexOf('id="hub-look"') > html.lastIndexOf("<style>"), "gaya Tool Hub dipasang paling akhir");
assert.ok(!html.includes("fonts.googleapis"), "font sama dengan tool lain (Inter), tanpa font eksternal");
// data halaman tetap utuh dan bisa dibaca
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const DATA = new Function(scripts.find((s) => s.startsWith("const DATA=")) + ";return DATA")();
assert.equal(DATA.emiten.length, 8);
assert.equal(DATA.pasar.periods.length, 24);
assert.equal((await get("/lain", await cookie())).status, 404);
assert.equal((await get("/", await cookie(), "POST")).status, 405);

// ---- pembaruan otomatis (update.mjs): parser sumber, tanpa jaringan ----
const U = await import("./update.mjs");
{
  // cuaca: cuaca terburuk per hari + suhu min/maks, dikelompokkan per tanggal setempat
  const e = (t, w, d) => ({ local_datetime: d, t, weather_desc: w });
  assert.deepEqual(U.dayWeather([e(25, "Berawan", "2026-12-24 08:00:00"), e(31, "Hujan Petir", "2026-12-24 14:00:00"), e(27, "Hujan Ringan", "2026-12-24 17:00:00"), e(24, "Cerah", "2026-12-25 02:00:00")]),
    { "2026-12-24": ["Hujan Petir", 25, 31], "2026-12-25": ["Cerah", 24, 24] });
  // Mahakam: data pasang surut tiap 10 menit di payload Next.js (tanda kutip di-escape), status di HTML
  const tide = Array.from({ length: 12 }, (_, i) => ({ est: String(2 + i / 10), t: `2026-12-23T${String(Math.floor(i / 6)).padStart(2, "0")}:${String(i % 6 * 10).padStart(2, "0")}+08:00` }));
  const pt = { id: "1", bmkgId: "64.11.04", name: "Long Apari", weather: "Hujan Ringan", temp: 22, windSpeed: 1.7, windDir: "SE", humidity: 98, forecasts: [{ time: "x" }] };
  const mh = `<script>self.__next_f.push([1,"${JSON.stringify({ tideData: tide, points: [pt] }).replace(/"/g, '\\"')}"])</script><div><span>Long Apari</span><span>Waspada</span></div>`;
  const m = U.parseMahakam(mh);
  assert.deepEqual(m.tide, [["2026-12-23T00:00", 2], ["2026-12-23T01:00", 2.6]], "per jam saja");
  assert.deepEqual(m.days, [["23 Des", "3,10 m (01.50)", "2,00 m (00.00)"]]);
  assert.deepEqual(m.points, [["Long Apari", "Waspada", "Hujan Ringan", "1,7 km/jam dari tenggara", "22 °C", "98%"]]);
  assert.equal(m.facts[0][1], "0 aman, 1 waspada");
  // Barito: payload Nuxt (devalue), waktu UTC -> WIB
  const nuxt = JSON.stringify([["ShallowReactive", 1], { data: 2 }, { forecastData: 3 }, { forecast_day1: 4 }, [5, 6],
    { time: 7, weather: 8, visibility: 9, wind_from: 10, wind_speed: 11, wind_gust: 12, wave_height: 13, current_speed: 14, tides: 15 },
    { time: 16, weather: 8, visibility: 17, wind_from: 10, wind_speed: 11, wind_gust: 18, wave_height: 19, current_speed: 14, tides: 20 },
    "2026-12-23 00:00 UTC", "Hujan Ringan", 7, "Barat", 6, 9, 0.8, 0.7, -1.22, "2026-12-23 08:00 UTC", 4, 16, 1.1, 1.45]);
  const b = U.parseBarito(`<script type="application/json" id="__NUXT_DATA__" data-ssr="true">${nuxt}</script>`, Date.parse("2026-12-23T00:00Z"));
  assert.deepEqual(b.tide, [["2026-12-23T07:00", -1.22], ["2026-12-23T15:00", 1.45]]);
  assert.deepEqual(b.days, [["23 Des", "+1,45 m (15.00)", "−1,22 m (07.00)", "1,1 m", "16 knot"]]);
  assert.equal(b.facts[1][1], "4 km");
  // HBA: teks siaran pers ESDM -> periode + empat kelas
  const art = "<p>Seluruh kelompok HBA periode kedua Desember 2026 menguat.</p><li>HBA (6.322 kcal/kg GAR): USD136,48 per ton</li><li>HBA I (5.300 kcal/kg GAR): USD110,15 per ton</li><li>HBA II (4.100 kcal/kg GAR): USD76,66 per ton</li><li>HBA III (3.400 kcal/kg GAR): USD54,13 per ton</li>";
  const h = U.parseHba(art);
  assert.equal(h.label, "Des II 2026");
  assert.deepEqual(h.val, { "HBA 6.322": 136.48, "HBA I 5.300": 110.15, "HBA II 4.100": 76.66, "HBA III 3.400": 54.13 });
  assert.equal(U.parseHba("<p>Berita lain</p>"), null);
  const M = { periods: ["Des I 2026", "Des II 2026"], hba: { "HBA 6.322": [136.01, 136.48], "HBA I 5.300": [103.4, null] }, derived: ["Des I 2026"], headline: "lama" };
  assert.equal(U.addHba(M, h), true, "isi yang kosong");
  assert.equal(M.hba["HBA I 5.300"][1], 110.15);
  assert.equal(M.headline, "lama", "periode lama: judul tidak diganti");
  assert.equal(U.addHba(M, { label: "Jan I 2027", key: 2027 * 24, val: { "HBA 6.322": 140, "HBA I 5.300": null } }, 2), true);
  assert.deepEqual(M.periods, ["Des II 2026", "Jan I 2027"], "periode baru di belakang, jendela digeser");
  assert.deepEqual(M.derived, []);
  assert.equal(M.headline, "HBA Januari 2027 periode pertama US$140,00 per ton, naik 2,6% dari periode sebelumnya");
  // Google News RSS + AI (tiruan): berita baru masuk, sumber ditandai ringkasan AI, tautan non-https dibuang
  const xml = `<rss><channel><item><title>Ekspor batubara ke China turun - Kontan</title><link>https://news.google.com/a</link><pubDate>Tue, 22 Dec 2026 02:00:37 GMT</pubDate><source url="x">Kontan</source></item><item><title>Spam</title><link>javascript:x</link><pubDate>Tue, 22 Dec 2026 02:00:37 GMT</pubDate><source>X</source></item></channel></rss>`;
  assert.deepEqual(U.rss(xml), [{ title: "Ekspor batubara ke China turun", src: "Kontan", url: "https://news.google.com/a", date: "2026-12-22" }]);
  const D = { katalis: { items: [{ date: "2026-12-01", title: "Lama", topic: "China", url: "https://lama" }] }, pasar: { log: [] } };
  const fake = async () => ({ text: 'Berikut: [{"i":0,"title":"Ekspor ke China turun","detail":"Pengapalan melemah.","topic":"China","volume":"turun","price":"naik banget"}]', model: "tiruan" });
  assert.equal(await U.katalis(D, { aiFn: fake, xml }), "1 berita (tiruan)");
  assert.equal(D.katalis.items[0].src, "Kontan (ringkasan AI)");
  assert.equal(D.katalis.items[0].price, "belum jelas", "nilai arah di luar pilihan -> belum jelas");
  assert.equal(D.katalis.items.length, 2);
  assert.equal(await U.katalis(D, { aiFn: fake, xml }), "tidak ada berita baru", "berita yang sama tidak masuk dua kali");
  // DATA dibaca dan ditulis ulang utuh; '<' di-escape supaya teks berita tidak bisa menutup <script>
  const page = fs.readFileSync(new URL("./page.html", import.meta.url), "utf8"), pos = U.readData(page);
  assert.equal(U.writeData(page, pos, pos.D), page.slice(0, pos.a + 19) + JSON.stringify(pos.D).replace(/</g, "\\u003c") + page.slice(pos.b));
  pos.D.katalis.items[0].title = "</script><b>x";
  const out = U.writeData(page, pos, pos.D);
  assert.ok(!out.includes("</script><b>x") && U.readData(out).D.katalis.items[0].title === "</script><b>x");
  // pembaca zip (untuk xlsx Bank Dunia) menolak berkas yang bukan zip
  assert.throws(() => U.unzip(Buffer.from("bukan zip")), /bukan berkas zip/);
}

console.log("coal-data: semua tes lolos");
