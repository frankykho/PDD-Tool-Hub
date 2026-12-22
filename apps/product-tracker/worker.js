// Product Tracker — Cloudflare Worker: daftar produk / fitur yang sedang dibangun, dengan report PDF (cetak browser).
// Login lewat Tool Hub (app "product"). Secret: SSO_SECRET (sama dengan Tool Hub).
// - "/"        -> halaman (hanya di dalam dashboard Tool Hub)
// - "/api/*"   -> data; viewer hanya membaca & export PDF, editor/admin menambah, mengubah, menghapus
// Isian ditulis dalam Bahasa Indonesia; saat Tool Hub berbahasa Inggris halaman meminta /api/items/translate:
// terjemahan dibuat AI (shared/ai.js) sekali, disimpan di kolom en, dan dikosongkan lagi setiap isian diubah.
// DB = insight-db (dipakai bersama karena akun gratis maks. 10 database D1); semua tabel berawalan pt_.
import { title, profileScript } from "../../shared/profile.js";
import { themeHead } from "../../shared/theme.js";
import { ai, AiError } from "../../shared/ai.js";
import EN from "./i18n.js";
import PAGE from "./page.html";

/* =========================================================
   LOGIN LEWAT TOOL HUB (sama dengan Feature Intelligence)
   ========================================================= */
const HUBSSO = (() => {
  const APP = "product", COOKIE = "hub_" + APP, HOURS = 2, te = new TextEncoder();
  // SameSite=None + Partitioned: cookie tetap terkirim saat tool tampil di dalam dashboard Tool Hub (bingkai).
  // Karena itu permintaan yang MENGUBAH data wajib lolos sameOrigin() di bawah.
  const CK = "Path=/; HttpOnly; Secure; SameSite=None; Partitioned";
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const unb64 = (s) => { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
  const eq = (a, b) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
  const sign = async (secret, body) => b64(await crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", te.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), te.encode(body)));
  // isi tiket/sesi kalau tanda tangannya sah, untuk tool ini, dan belum kedaluwarsa; selain itu null
  const open = async (env, tok) => {
    const [body, sig] = String(tok || "").split(".");
    if (!body || !sig || !eq(await sign(env.SSO_SECRET, body), sig)) return null;
    let p; try { p = JSON.parse(new TextDecoder().decode(unb64(body))); } catch (e) { return null; }
    return p && p.app === APP && p.x > Date.now() ? p : null;
  };
  const hub = (env) => (env.HUB_URL || "").replace(/\/+$/, "");
  const go = (to, extra = {}) => new Response(null, { status: 303, headers: { location: to, "cache-control": "no-store", ...extra } });
  return {
    ready: (env) => String(env.SSO_SECRET || "").length >= 32,
    notReady: () => new Response("Tool ini belum dikonfigurasi: pasang secret SSO_SECRET (sama dengan di Tool Hub).", { status: 500, headers: { "content-type": "text/plain; charset=utf-8" } }),
    /** Kembali dari hub membawa ?hub_t=... -> tukar dengan cookie sesi 2 jam. null kalau alamat tidak membawa tiket. */
    // ponytail: akses yang dicabut di hub terasa paling lambat 2 jam; perpendek HOURS bila perlu lebih cepat
    async ticket(request, env) {
      const url = new URL(request.url), t = url.searchParams.get("hub_t");
      if (!t) return null;
      const p = await open(env, t); url.searchParams.delete("hub_t");
      if (!p) return go(url.pathname + url.search);
      const body = b64(te.encode(JSON.stringify({ ...p, x: Date.now() + HOURS * 3600e3 })));
      return go(url.pathname + url.search, { "set-cookie": `${COOKIE}=${body}.${await sign(env.SSO_SECRET, body)}; ${CK}; Max-Age=${HOURS * 3600}` });
    },
    /** Pengguna dari cookie: { e: email, n: nama, u: username, a: hak akses, adm: admin hub } atau null. */
    async user(request, env) {
      const m = (request.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + COOKIE + "=([^;]+)"));
      return m ? open(env, m[1]) : null;
    },
    login: (request, env, path) => { const url = new URL(request.url); return go(`${hub(env)}/sso?app=${APP}&back=${encodeURIComponent(url.origin + (path || url.pathname + url.search))}`); },
    logout: (env) => go(hub(env) + "/logout", { "set-cookie": `${COOKIE}=; ${CK}; Max-Age=0` }),
    /** Permintaan yang mengubah data hanya boleh datang dari halaman tool ini sendiri (cegah CSRF). */
    sameOrigin: (request) => { const o = request.headers.get("origin"); return !o || o === new URL(request.url).origin; },
    /** Halaman aplikasi hanya dipakai di dalam dashboard: dibuka langsung -> pindah ke tab-nya di hub. */
    onlyInHub: (env) => `if(window.top===window.self)location.replace(${JSON.stringify(hub(env) + "/#" + APP)});`,
    frame: (env) => `frame-ancestors 'self' ${hub(env)}`,
  };
})();
const ROLES = ["admin", "editor", "viewer"];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const json = (v, status = 200) => Response.json(v, { status, headers: { "cache-control": "no-store" } });

/* =========================================================
   TABEL (insight-db, awalan pt_)
   ========================================================= */
export const STATUSES = ["Ide", "Perencanaan", "Dalam pengembangan", "Uji coba", "Live", "Ditunda", "Dihentikan"];
// kolom isian -> panjang maksimum
const FIELDS = { name: 200, description: 3000, status: 40, objective: 2000, remarks: 2000 };
export async function ptMigrate(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS pt_items (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, status TEXT, objective TEXT, remarks TEXT, created_by TEXT, created_at TEXT, updated_by TEXT, updated_at TEXT, en TEXT)").run();
  // tabel lama (sebelum ada terjemahan): tambah kolom en; "duplicate column" = sudah ada
  await env.DB.prepare("ALTER TABLE pt_items ADD COLUMN en TEXT").run().catch((e) => { if (!/duplicate column/i.test(e.message)) throw e; });
}
let ready = false, retryAt = 0;
// Persiapan tabel ikut MENULIS ke D1. Kalau ditolak (mis. kuota tulis harian habis), data tetap bisa dibaca; dicoba lagi 10 menit kemudian.
async function ensure(env) {
  if (ready || Date.now() < retryAt) return;
  try { await ptMigrate(env); ready = true; }
  catch (e) { retryAt = Date.now() + 10 * 60e3; console.log("ptMigrate gagal, data tetap dibaca:", e.message); }
}

/* =========================================================
   HALAMAN & API
   ========================================================= */
function page(env, me) {
  const head = `<title>${esc(title(env, "Product Tracker"))}</title>${profileScript(env)}${themeHead("", EN)}<script>${HUBSSO.onlyInHub(env)}window.PT=${JSON.stringify({ me, STATUSES }).replace(/</g, "\\u003c")};</script>`;
  return PAGE.replace("<title>Product Tracker</title>", () => head);
}

const now = () => new Date().toISOString();
const s = (v, max) => (typeof v === "string" || typeof v === "number" ? String(v) : "").trim().slice(0, max);
/** Isian yang dirapikan dari body; { error } bila nama kosong atau status di luar daftar. */
function clean(b) {
  const f = Object.fromEntries(Object.entries(FIELDS).map(([k, max]) => [k, s(b[k], max)]));
  if (!f.name) return { error: "Isi nama produk / fitur." };
  if (!STATUSES.includes(f.status)) return { error: "Status tidak dikenal." };
  return f;
}

/* ---------- terjemahan English ---------- */
const TR_KEYS = ["name", "description", "objective", "remarks"], TR_BATCH = 20;
const TR_RULES = `You translate Indonesian text from an internal product / feature list of an Indonesian securities company into natural, concise business English.
Input: a JSON object { "<id>": { "name": ..., "description": ..., "objective": ..., "remarks": ... } }.
Output ONLY JSON: { "translations": { "<id>": { "name": ..., "description": ..., "objective": ..., "remarks": ... } } } with every id and every field.
Keep unchanged: product, app, tool and company names that are proper names (e.g. Copy Studio, iKISI, SATS Radar); stock / fund / ETF codes; numbers, amounts, dates, URLs; line breaks.
Use standard finance terms (reksa dana = mutual fund, obligasi = bond, saham = stock, NAB = NAV, nasabah = client). Text already in English stays as is. Empty stays empty. Do not add explanations.`;
const parseEn = (v) => { try { const o = JSON.parse(v); return o && typeof o === "object" ? o : null; } catch { return null; } };
/** Terjemahkan sampai TR_BATCH baris yang belum punya terjemahan. -> { done, more, note }. call = ai (tes: tiruan). */
export async function translateItems(env, call = ai) {
  const rows = (await env.DB.prepare(`SELECT id, ${TR_KEYS.join(", ")}, updated_at FROM pt_items WHERE en IS NULL ORDER BY created_at LIMIT ${TR_BATCH + 1}`).all()).results;
  const more = rows.length > TR_BATCH, list = rows.slice(0, TR_BATCH);
  if (!list.length) return { done: 0, more: false, note: "" };
  const input = Object.fromEntries(list.map((r) => [r.id, Object.fromEntries(TR_KEYS.map((k) => [k, r[k] || ""]))]));
  let o;
  try {
    const { text } = await call(env, TR_RULES, JSON.stringify(input), Math.ceil(JSON.stringify(input).length / 2) + 600, undefined, { temperature: 0.2, json: true });
    o = (JSON.parse(String(text).replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, "")) || {}).translations || {};
  } catch (e) { return { done: 0, more: false, note: e instanceof AiError ? e.message : "Jawaban AI tidak terbaca." }; }
  const ok = list.filter((r) => o[r.id] && typeof o[r.id] === "object");
  // updated_at ikut dicek: isian yang diubah saat AI bekerja tidak menerima terjemahan teks lamanya
  if (ok.length) await env.DB.batch(ok.map((r) => env.DB.prepare("UPDATE pt_items SET en=? WHERE id=? AND updated_at=?")
    .bind(JSON.stringify(Object.fromEntries(TR_KEYS.map((k) => [k, s(o[r.id][k], FIELDS[k]) || r[k] || ""]))), r.id, r.updated_at)));
  return { done: ok.length, more: more && ok.length > 0, note: ok.length < list.length ? "Sebagian isian belum bisa diterjemahkan." : "" };
}

async function api(req, env, u, me, can) {
  const path = u.pathname, m = req.method;
  if (m === "GET") {
    if (path === "/api/me") return json({ name: me.name, role: me.role });
    if (path === "/api/items") return json({ items: (await env.DB.prepare("SELECT * FROM pt_items ORDER BY created_at, id").all()).results.map((r) => ({ ...r, en: parseEn(r.en) })) });
    return json({ error: "Tidak ditemukan" }, 404);
  }
  // terjemahan = data turunan, jadi viewer (yang membuka dalam bahasa Inggris) juga boleh memicunya
  if (m === "POST" && path === "/api/items/translate") return json(await translateItems(env));
  if (!can("editor")) return json({ error: "Hanya editor atau admin yang bisa mengubah data." }, 403);
  if (path !== "/api/items") return json({ error: "Tidak ditemukan" }, 404);
  const b = await req.json().catch(() => ({}));
  if (m === "DELETE") {
    const r = await env.DB.prepare("DELETE FROM pt_items WHERE id=?").bind(s(b.id, 64)).run();
    return r.meta && r.meta.changes === 0 ? json({ error: "Produk / fitur tidak ditemukan." }, 404) : json({ ok: true });
  }
  const f = clean(b);
  if (f.error) return json(f, 400);
  const t = now(), vals = Object.keys(FIELDS).map((k) => f[k]);
  if (m === "POST") {
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO pt_items (id, name, description, status, objective, remarks, created_by, created_at, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(id, ...vals, me.u, t, me.u, t).run();
    return json({ id });
  }
  if (m === "PATCH") {
    const r = await env.DB.prepare("UPDATE pt_items SET name=?, description=?, status=?, objective=?, remarks=?, updated_by=?, updated_at=?, en=NULL WHERE id=?").bind(...vals, me.u, t, s(b.id, 64)).run();
    return r.meta && r.meta.changes === 0 ? json({ error: "Produk / fitur tidak ditemukan." }, 404) : json({ ok: true });
  }
  return json({ error: "Tidak ditemukan" }, 404);
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (!HUBSSO.ready(env)) return HUBSSO.notReady();
    const tk = await HUBSSO.ticket(req, env); if (tk) return tk;
    if (u.pathname === "/login") return HUBSSO.login(req, env, "/");
    if (u.pathname === "/logout") return HUBSSO.logout(env);
    // peran (viewer / editor) datang dari Tool Hub; admin hub selalu admin di sini
    const hu = await HUBSSO.user(req, env), hr = hu ? (hu.adm ? "admin" : hu.a) : null;
    const me = hu && ROLES.includes(hr) ? { u: hu.u || hu.e, name: hu.n || hu.u || hu.e, role: hr } : null;
    const can = (role) => !!me && (me.role === "admin" || me.role === role || (role === "viewer" && me.role === "editor"));
    // permintaan yang mengubah data hanya dari halaman ini sendiri (cookie sesi bisa terkirim dari dalam bingkai Tool Hub)
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && !HUBSSO.sameOrigin(req)) return json({ error: "Permintaan ditolak." }, 403);
    try {
      if (u.pathname === "/" || u.pathname === "/index.html") {
        if (!me) return HUBSSO.login(req, env);
        await ensure(env);
        return new Response(page(env, me), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "content-security-policy": HUBSSO.frame(env), "x-robots-tag": "noindex" } });
      }
      if (u.pathname.startsWith("/api/")) {
        if (!me) return json({ error: "Sesi habis. Muat ulang halaman." }, 401);
        await ensure(env);
        return await api(req, env, u, me, can);
      }
      return new Response("Tidak ditemukan", { status: 404 });
    } catch (e) {
      if (/daily row write limit/i.test(e.message)) return json({ error: "Kuota tulis database harian (paket gratis Cloudflare) sudah habis. Data tetap bisa dilihat; perubahan bisa disimpan lagi setelah pukul 07.00 WIB." }, 503);
      return json({ error: "Gagal: " + e.message }, 500);
    }
  },
};
