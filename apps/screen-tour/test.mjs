// Cek Tur Layar: tabel st_ di insight-db, login & hak akses, simpan tur + kotak, halaman & gambar publik.
// Jalankan: node apps/screen-tour/test.mjs   (Node 22.15+). D1 ditiru dengan node:sqlite.
import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { webcrypto } from "node:crypto";

registerHooks({
  load(url, ctx, next) {
    if (url.startsWith("file:") && url.endsWith(".html")) return { format: "module", shortCircuit: true, source: "export default " + JSON.stringify(fs.readFileSync(fileURLToPath(url), "utf8")) };
    return next(url, ctx);
  },
});
const { default: worker, stMigrate, cleanSpots } = await import("./worker.js");
const { ptMigrate } = await import("../product-tracker/worker.js");

function d1() {
  const db = new DatabaseSync(":memory:");
  const st = (sql, args = []) => ({
    bind: (...a) => st(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes } }; },
  });
  return { db, prepare: (sql) => st(sql), batch: async (list) => { const out = []; for (const x of list) out.push(await x.run()); return out; } };
}
const SECRET = "s".repeat(40), HUB = "https://hub.acme.test", BASE = "https://tour.acme.test";
const env = { SSO_SECRET: SECRET, DB: d1(), HUB_URL: HUB, PROFILE: JSON.stringify({ urls: { hub: HUB, tour: BASE } }) };

const te = new TextEncoder();
const b64 = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function cookie(role) {
  const body = b64(te.encode(JSON.stringify({ app: "tour", x: Date.now() + 36e5, e: role + "@acme.test", n: "Tim " + role, u: role, a: role === "hubadmin" ? "lain" : role, adm: role === "hubadmin" })));
  const key = await webcrypto.subtle.importKey("raw", te.encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return `hub_tour=${body}.${b64(await webcrypto.subtle.sign("HMAC", key, te.encode(body)))}`;
}
const call = async (method, path, body, role, origin = BASE) => {
  const headers = { origin };
  if (role) headers.cookie = await cookie(role);
  if (body != null) headers["content-type"] = "application/json";
  return worker.fetch(new Request(BASE + path, { method, headers, body: body == null ? undefined : JSON.stringify(body) }), env, { waitUntil() {} });
};

// tabel tool lain di insight-db supaya nama yang bentrok ketahuan
await ptMigrate(env); await stMigrate(env); await stMigrate(env);   // idempoten
assert.ok(env.DB.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='st_tours'").get());

// login & hak akses
assert.equal((await call("GET", "/api/tours", null, null)).status, 401);
assert.equal((await call("GET", "/", null, null)).status, 303, "tanpa login -> ke hub");
assert.equal((await call("GET", "/", null, "viewer")).status, 303, "peran di luar editor/admin -> tidak masuk");
assert.equal((await call("GET", "/", null, "hubadmin")).status, 200, "admin hub selalu boleh");
assert.match(await (await call("GET", "/", null, "editor")).text(), /window\.ST=/);

// buat, simpan, baca
const { id } = await (await call("POST", "/api/tours", { title: "Home" }, "editor")).json();
assert.equal((await call("POST", "/api/tours", { title: "x" }, "editor", "https://evil.test")).status, 403, "origin lain ditolak");
const png = Buffer.from("89504e470d0a1a0a", "hex"), img = "data:image/png;base64," + png.toString("base64");
const spots = [
  { x: 0.1, y: 0.2, w: 0.3, h: 0.1, name: "Top Up", desc: "Tambah dana", goal: "Isi dana", url: "https://tutorial.acme.test/#/k/a/b/1" },
  { x: 0.9, y: 0.9, w: 0.5, h: 0.5, name: "</script><b>", desc: "", goal: "", url: "javascript:alert(1)" },
  { x: 0.5, y: 0.5, w: 0.001, h: 0.1, name: "terlalu kecil" },
];
assert.equal((await call("PUT", `/api/tours/${id}`, { title: " ", spots }, "editor")).status, 400, "judul wajib");
assert.equal((await call("PUT", `/api/tours/${id}`, { title: "Home", spots, image: "data:text/html;base64,PGI+", iw: 10, ih: 10 }, "editor")).status, 400, "bukan gambar ditolak");
assert.equal((await call("PUT", `/api/tours/${id}`, { title: "Home", spots, image: img, iw: 0, ih: 10 }, "editor")).status, 400, "ukuran wajib");
assert.equal((await call("PUT", `/api/tours/${id}`, { title: "Home", spots, image: img, iw: 1080, ih: 2340 }, "editor")).status, 200);
const { tour } = await (await call("GET", `/api/tours/${id}`, null, "editor")).json();
assert.equal(tour.spots.length, 2, "kotak terlalu kecil dibuang");
assert.deepEqual(tour.spots[1], { x: 0.9, y: 0.9, w: 0.09999999999999998, h: 0.09999999999999998, name: "</script><b>", desc: "", goal: "", url: "" }, "kotak dipotong ke tepi, link non-http dibuang");
assert.match(tour.img, new RegExp(`^/img/${id}\\?v=`));
const { tours } = await (await call("GET", "/api/tours", null, "editor")).json();
assert.deepEqual(tours.map((t) => [t.title, t.n, t.has_img]), [["Home", 2, true]]);
assert.ok(!("image" in tours[0]), "daftar tidak membawa gambar");
// simpan tanpa image: gambar lama tetap
await call("PUT", `/api/tours/${id}`, { title: "Home 2", spots: [] }, "editor");
assert.equal(env.DB.db.prepare("SELECT image FROM st_tours WHERE id=?").get(id).image, img);

// halaman & gambar publik (tanpa login)
await call("PUT", `/api/tours/${id}`, { title: "Home", spots }, "editor");
const v = await call("GET", `/v/${id}`, null, null);
assert.equal(v.status, 200);
const html = await v.text();
assert.match(html, /window\.TOUR=/);
assert.ok(!html.includes("</script><b>"), "isi tur tidak bisa menutup <script>");
await call("PUT", `/api/tours/${id}`, { title: "**Home** *baru*", spots }, "editor");
assert.match(await (await call("GET", `/v/${id}`, null, null)).text(), /<title>Home baru<\/title>/, "judul tab tanpa tanda ** / *");
const im = await call("GET", tour.img, null, null);
assert.equal(im.headers.get("content-type"), "image/png");
assert.deepEqual(Buffer.from(await im.arrayBuffer()), png);
assert.match(im.headers.get("cache-control"), /immutable/);
assert.equal((await call("GET", "/v/00000000-0000-0000-0000-000000000000", null, null)).status, 404);
assert.equal((await call("GET", "/img/00000000-0000-0000-0000-000000000000", null, null)).status, 404);

// halaman Kenali Menu (satu link): hanya tur bertanda tampil, punya screenshot, dan punya menu
const homeTours = async () => { const h = await (await call("GET", "/menu", null, null)).text(); return JSON.parse(h.match(/window\.HOME=(.*?);<\/script>/)[1]).tours; };
assert.deepEqual(await homeTours(), [], "draf tidak tampil");
await call("PUT", `/api/tours/${id}`, { title: "Home", cat: "Beranda", pub: true, spots }, "editor");
const { id: id2 } = await (await call("POST", "/api/tours", { title: "Kosong" }, "editor")).json();
await call("PUT", `/api/tours/${id2}`, { title: "Kosong", pub: true, spots }, "editor");   // tanpa screenshot
let ht = await homeTours();
assert.deepEqual(ht.map((t) => [t.title, t.cat, t.menus]), [["Home", "Beranda", ["Top Up", "</script><b>"]]]);
assert.ok(!("spots" in ht[0]) && !("image" in ht[0]), "halaman Kenali Menu hanya membawa nama menu");
assert.deepEqual((await (await call("GET", "/api/tours", null, "editor")).json()).tours.map((t) => [t.title, t.pub, t.cat]).sort(), [["Home", true, "Beranda"], ["Kosong", true, ""]]);
await call("PUT", `/api/tours/${id}`, { title: "Home", cat: "Beranda", spots }, "editor");
assert.deepEqual(await homeTours(), [], "tanda tampil dilepas -> hilang dari halaman Kenali Menu");
// urutan manual: kategori ikut tur pertamanya, tur tanpa urutan di belakang
const mk = async (title, cat) => { const { id: x } = await (await call("POST", "/api/tours", { title }, "editor")).json(); await call("PUT", `/api/tours/${x}`, { title, cat, pub: true, spots, image: img, iw: 10, ih: 10 }, "editor"); return x; };
const a1 = await mk("A1", "Akun"), b1 = await mk("B1", "Beranda"), a2 = await mk("A2", "Akun");
assert.deepEqual((await homeTours()).map((t) => t.title), ["A1", "B1", "A2"], "tanpa urutan = waktu dibuat");
assert.equal((await call("POST", "/api/order", { ids: [b1, a2] }, "editor")).status, 200);
assert.deepEqual((await homeTours()).map((t) => t.title), ["B1", "A2", "A1"], "urutan manual dulu, sisanya di belakang");
assert.equal((await call("POST", "/api/order", { ids: ["bukan-id"] }, "editor")).status, 400);
assert.equal((await call("POST", "/api/order", { ids: [a1] }, "editor", "https://evil.test")).status, 403);
for (const x of [a1, b1, a2]) await call("DELETE", `/api/tours/${x}`, null, "editor");
// tabel lama tanpa kolom cat / pub / ord ikut dimigrasi
const old = d1(); old.db.exec("CREATE TABLE st_tours (id TEXT PRIMARY KEY, title TEXT NOT NULL, image TEXT, iw INTEGER, ih INTEGER, spots TEXT, created_by TEXT, created_at TEXT, updated_by TEXT, updated_at TEXT)");
await stMigrate({ DB: old }); await stMigrate({ DB: old });
assert.ok(old.db.prepare("SELECT cat, pub, ord FROM st_tours").all());

// hapus
assert.equal((await call("DELETE", `/api/tours/${id}`, null, "editor")).status, 200);
assert.equal((await call("DELETE", `/api/tours/${id}`, null, "editor")).status, 404);
assert.equal((await call("GET", `/v/${id}`, null, null)).status, 404);
assert.deepEqual(cleanSpots("bukan daftar"), []);

console.log("screen-tour: semua tes lolos");
