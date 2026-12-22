// Cek Product Tracker: tabel pt_ di insight-db (bersama Feature Intelligence dkk.), login, hak akses, tambah/ubah/hapus.
// Jalankan: node apps/product-tracker/test.mjs   (Node 22.15+). D1 ditiru dengan node:sqlite.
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
const { default: worker, ptMigrate, translateItems } = await import("./worker.js");
const { ftMigrate } = await import("../feature-intel/worker.js");

function d1() {
  const db = new DatabaseSync(":memory:");
  const st = (sql, args = []) => ({
    bind: (...a) => st(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes } }; },
  });
  return { db, prepare: (sql) => st(sql), batch: async (list) => { const out = []; for (const x of list) out.push(await x.all()); return out; } };
}
const SECRET = "s".repeat(40), HUB = "https://hub.acme.test", BASE = "https://product.acme.test";
const env = { SSO_SECRET: SECRET, DB: d1(), HUB_URL: HUB, PROFILE: JSON.stringify({ urls: { hub: HUB, product: BASE } }) };

const te = new TextEncoder();
const b64 = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function cookie(role) {
  const body = b64(te.encode(JSON.stringify({ app: "product", x: Date.now() + 36e5, e: role + "@acme.test", n: "Tim " + role, u: role, a: role === "hubadmin" ? "viewer" : role, adm: role === "hubadmin" })));
  const key = await webcrypto.subtle.importKey("raw", te.encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return `hub_product=${body}.${b64(await webcrypto.subtle.sign("HMAC", key, te.encode(body)))}`;
}
const call = async (method, path, body, role, origin = BASE) => {
  const headers = { origin };
  if (role) headers.cookie = await cookie(role);
  if (body != null) headers["content-type"] = "application/json";
  return worker.fetch(new Request(BASE + path, { method, headers, body: body == null ? undefined : JSON.stringify(body) }), env, { waitUntil() {} });
};

// tabel tool lain di insight-db supaya nama yang bentrok ketahuan
await ftMigrate(env); await ptMigrate(env); await ptMigrate(env);   // idempoten
assert.ok(env.DB.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='pt_items'").get());

// login & hak akses
assert.equal((await call("GET", "/api/items", null, null)).status, 401);
assert.equal((await call("GET", "/", null, null)).status, 303, "tanpa login -> ke hub");
assert.deepEqual(await (await call("GET", "/api/me", null, "hubadmin")).json(), { name: "Tim hubadmin", role: "admin" }, "admin hub selalu admin");
const page = await call("GET", "/", null, "viewer");
assert.equal(page.status, 200);
assert.match(await page.text(), /window\.PT=/);
const item = { name: "Copy Studio", description: "Cek caption", status: "Live", objective: "Konten patuh", remarks: "v2" };
assert.equal((await call("POST", "/api/items", item, "viewer")).status, 403, "viewer tidak bisa menambah");
assert.equal((await call("POST", "/api/items", item, "editor", "https://evil.test")).status, 403, "origin lain ditolak");

// validasi
assert.equal((await call("POST", "/api/items", { ...item, name: " " }, "editor")).status, 400);
assert.equal((await call("POST", "/api/items", { ...item, status: "Entah" }, "editor")).status, 400);

// tambah, ubah, hapus
const { id } = await (await call("POST", "/api/items", item, "editor")).json();
await call("POST", "/api/items", { ...item, name: "Tool kedua", status: "Ide" }, "hubadmin");
let { items } = await (await call("GET", "/api/items", null, "viewer")).json();
assert.deepEqual(items.map((x) => x.name), ["Copy Studio", "Tool kedua"], "urut sesuai waktu dibuat");
assert.equal(items[0].created_by, "editor");
assert.equal((await call("PATCH", "/api/items", { ...item, id, status: "Uji coba", remarks: "x".repeat(5000) }, "editor")).status, 200);
({ items } = await (await call("GET", "/api/items", null, "viewer")).json());
assert.equal(items[0].status, "Uji coba");
assert.equal(items[0].remarks.length, 2000, "isian dipotong ke batas");
assert.equal((await call("PATCH", "/api/items", { ...item, id: "tidak-ada" }, "editor")).status, 404);
assert.equal((await call("DELETE", "/api/items", { id }, "editor")).status, 200);
assert.equal((await call("DELETE", "/api/items", { id }, "editor")).status, 404);
({ items } = await (await call("GET", "/api/items", null, "viewer")).json());
assert.deepEqual(items.map((x) => x.name), ["Tool kedua"]);

// terjemahan English: AI tiruan menerjemahkan baris yang en-nya kosong; mengubah isian mengosongkan en lagi
let calls = 0;
const fakeAi = async (e, sys, user) => {
  calls++;
  const inp = JSON.parse(user);
  return { text: JSON.stringify({ translations: Object.fromEntries(Object.entries(inp).map(([k, v]) => [k, { name: v.name, description: "EN " + v.description, objective: "EN " + v.objective, remarks: "" }])) }) };
};
const id2 = items[0].id;
assert.equal(items[0].en, null, "baris baru belum punya terjemahan");
assert.deepEqual(await translateItems(env, fakeAi), { done: 1, more: false, note: "" });
({ items } = await (await call("GET", "/api/items", null, "viewer")).json());
assert.equal(items[0].en.description, "EN Cek caption");
assert.equal(items[0].en.remarks, "v2", "jawaban kosong -> teks asli");
assert.deepEqual(await translateItems(env, fakeAi), { done: 0, more: false, note: "" });
assert.equal(calls, 1, "yang sudah diterjemahkan tidak dikirim lagi ke AI");
await call("PATCH", "/api/items", { ...item, id: id2, name: "Tool kedua", description: "Baru" }, "editor");
({ items } = await (await call("GET", "/api/items", null, "viewer")).json());
assert.equal(items[0].en, null, "isian diubah -> terjemahan lama dibuang");
// AI gagal: tidak ada yang ditulis, pesan tampil
assert.match((await translateItems(env, async () => ({ text: "bukan json" }))).note, /tidak terbaca/);
// endpoint: viewer boleh memicu, origin lain ditolak
assert.equal((await call("POST", "/api/items/translate", {}, "viewer", "https://evil.test")).status, 403);
// data lama tanpa kolom en ikut dimigrasi
const old = d1(); old.db.exec("CREATE TABLE pt_items (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, status TEXT, objective TEXT, remarks TEXT, created_by TEXT, created_at TEXT, updated_by TEXT, updated_at TEXT)");
await ptMigrate({ DB: old }); await ptMigrate({ DB: old });
assert.ok(old.db.prepare("SELECT en FROM pt_items").all());

console.log("product-tracker: semua tes lolos");
