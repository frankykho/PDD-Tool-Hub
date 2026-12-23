// Tur Layar — Cloudflare Worker: satu screenshot aplikasi + kotak di tiap menu, masing-masing dengan penjelasan.
// Nasabah membuka /v/<id> (publik, tanpa login): ketuk menu mana saja, atau Lanjut / Kembali berurutan.
// Login lewat Tool Hub (app "tour") untuk membuat & mengubah tur. Secret: SSO_SECRET (sama dengan Tool Hub).
// - "/"          -> editor (hanya di dalam dashboard Tool Hub)
// - "/api/*"     -> data tur (editor / admin)
// - "/menu"      -> halaman awal "Kenali Menu" untuk nasabah (publik): satu link berisi semua tur yang ditandai "tampil", per kategori
// - "/v/<id>"    -> halaman tur untuk nasabah (publik)
// - "/img/<id>"  -> screenshot tur (publik)
// DB = insight-db (dipakai bersama karena akun gratis maks. 10 database D1); semua tabel berawalan st_.
// Screenshot disimpan di D1 sebagai data URL (sudah dikecilkan di browser, maks. ~1,3 MB) supaya tidak perlu commit / deploy.
import { Buffer } from "node:buffer";
import { title, profileScript, profile } from "../../shared/profile.js";
import { themeHead } from "../../shared/theme.js";
import EN from "./i18n.js";
import PAGE from "./page.html";
import VIEW from "./view.html";
import HOME from "./home.html";

/* =========================================================
   LOGIN LEWAT TOOL HUB (sama dengan Product Tracker)
   ========================================================= */
const HUBSSO = (() => {
  const APP = "tour", COOKIE = "hub_" + APP, HOURS = 2, te = new TextEncoder();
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
const ROLES = ["admin", "editor"];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const json = (v, status = 200) => Response.json(v, { status, headers: { "cache-control": "no-store" } });
const inline = (v) => JSON.stringify(v).replace(/</g, "\\u003c");

/* =========================================================
   TABEL (insight-db, awalan st_)
   ========================================================= */
export async function stMigrate(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS st_tours (id TEXT PRIMARY KEY, title TEXT NOT NULL, image TEXT, iw INTEGER, ih INTEGER, spots TEXT, created_by TEXT, created_at TEXT, updated_by TEXT, updated_at TEXT, cat TEXT, pub INTEGER DEFAULT 0, ord INTEGER)").run();
  // tabel lama: tambah kategori, tanda tampil, & urutan manual; "duplicate column" = sudah ada
  for (const c of ["cat TEXT", "pub INTEGER DEFAULT 0", "ord INTEGER"])
    await env.DB.prepare("ALTER TABLE st_tours ADD COLUMN " + c).run().catch((e) => { if (!/duplicate column/i.test(e.message)) throw e; });
}
let ready = false, retryAt = 0;
// Persiapan tabel ikut MENULIS ke D1. Kalau ditolak (mis. kuota tulis harian habis), data tetap bisa dibaca; dicoba lagi 10 menit kemudian.
async function ensure(env) {
  if (ready || Date.now() < retryAt) return;
  try { await stMigrate(env); ready = true; }
  catch (e) { retryAt = Date.now() + 10 * 60e3; console.log("stMigrate gagal, data tetap dibaca:", e.message); }
}

/* =========================================================
   VALIDASI
   ========================================================= */
export const MAX_SPOTS = 80, MAX_IMAGE = 1_800_000;   // D1: maks. 2 MB per baris
const s = (v, max) => (typeof v === "string" || typeof v === "number" ? String(v) : "").trim().slice(0, max);
const frac = (v) => Math.min(1, Math.max(0, Number(v) || 0));
const httpUrl = (v) => { const t = s(v, 500); return /^https?:\/\/\S+$/i.test(t) ? t : ""; };
/** Kotak menu dari body: posisi dalam pecahan 0–1 dari lebar/tinggi screenshot; kotak yang terlalu kecil dibuang. */
export function cleanSpots(list) {
  return (Array.isArray(list) ? list : []).slice(0, MAX_SPOTS).map((p) => {
    const x = frac(p && p.x), y = frac(p && p.y);
    return { x, y, w: Math.min(frac(p.w), 1 - x), h: Math.min(frac(p.h), 1 - y), name: s(p.name, 80), desc: s(p.desc, 600), goal: s(p.goal, 300), url: httpUrl(p.url) };
  }).filter((p) => p.w >= 0.005 && p.h >= 0.003);
}
const IMG_RE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;
const parse = (v) => { try { const o = JSON.parse(v); return Array.isArray(o) ? o : []; } catch { return []; } };
const imgUrl = (r) => `/img/${r.id}?v=${encodeURIComponent(r.updated_at)}`;
const pub = (r) => ({ id: r.id, title: r.title, cat: r.cat || "", pub: !!r.pub, iw: r.iw, ih: r.ih, spots: parse(r.spots), img: r.image ? imgUrl(r) : "", updated_at: r.updated_at });
const plain = (v) => String(v || "").replace(/\*\*(.+?)\*\*/g, "$1").replace(/\*(.+?)\*/g, "$1");

/* =========================================================
   HALAMAN & API
   ========================================================= */
function page(env, me) {
  const head = `<title>${esc(title(env, "Tur Layar"))}</title>${profileScript(env)}${themeHead("", EN)}<script>${HUBSSO.onlyInHub(env)}window.ST=${inline({ me, MAX_SPOTS, MAX_IMAGE })};</script>`;
  return PAGE.replace("<title>Tur Layar</title>", () => head);
}
function view(env, t) {
  const head = `<title>${esc(plain(t.title))}</title>${profileScript(env)}${themeHead("", EN)}<script>window.TOUR=${inline(pub(t))};</script>`;
  return VIEW.replace("<title>Tur Layar</title>", () => head);
}
/** Halaman awal: tur bertanda tampil yang sudah punya screenshot & menu, sesuai urutan manual (tur baru di belakang). */
async function home(env) {
  const rows = (await env.DB.prepare("SELECT id, title, cat, spots, iw, ih, updated_at FROM st_tours WHERE pub=1 AND image IS NOT NULL ORDER BY ord IS NULL, ord, created_at").all()).results;
  const tours = rows.map((r) => ({ id: r.id, title: r.title, cat: r.cat || "", iw: r.iw, ih: r.ih, img: imgUrl(r), menus: parse(r.spots).map((p) => p.name) })).filter((t) => t.menus.length);
  const app = (profile(env).app || {}).name || "";
  const head = `<title>${esc(app ? "Kenali Menu " + app : "Kenali Menu Aplikasi")}</title>${profileScript(env)}${themeHead("", EN)}<script>window.HOME=${inline({ app, tours })};</script>`;
  return HOME.replace("<title>Tur Layar</title>", () => head);
}

const ID_RE = /^\/api\/tours\/([0-9a-f-]{36})$/;
async function api(req, env, u, me) {
  const path = u.pathname, m = req.method, id = (path.match(ID_RE) || [])[1];
  if (m === "GET" && path === "/api/tours")
    return json({ tours: (await env.DB.prepare("SELECT id, title, cat, pub, ord, spots, image IS NOT NULL AS has_img, updated_at, updated_by FROM st_tours ORDER BY updated_at DESC").all()).results
      .map((r) => ({ id: r.id, title: r.title, cat: r.cat || "", pub: !!r.pub, ord: r.ord, n: parse(r.spots).length, has_img: !!r.has_img, updated_at: r.updated_at, updated_by: r.updated_by })) });
  if (m === "POST" && path === "/api/tours") {
    const b = await req.json().catch(() => ({})), t = new Date().toISOString(), nid = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO st_tours (id, title, spots, created_by, created_at, updated_by, updated_at) VALUES (?, ?, '[]', ?, ?, ?, ?)").bind(nid, s(b.title, 120) || "Tur baru", me.u, t, me.u, t).run();
    return json({ id: nid });
  }
  // urutan manual: daftar id dari atas ke bawah (kategori mengikuti tur pertamanya di daftar ini)
  if (m === "POST" && path === "/api/order") {
    const b = await req.json().catch(() => ({})), ids = Array.isArray(b.ids) ? b.ids.filter((x) => typeof x === "string" && /^[0-9a-f-]{36}$/.test(x)).slice(0, 500) : [];
    if (!ids.length) return json({ error: "Urutan kosong." }, 400);
    await env.DB.batch(ids.map((x, i) => env.DB.prepare("UPDATE st_tours SET ord=? WHERE id=?").bind(i, x)));
    return json({ ok: true });
  }
  if (!id) return json({ error: "Tidak ditemukan" }, 404);
  if (m === "GET") {
    const r = await env.DB.prepare("SELECT * FROM st_tours WHERE id=?").bind(id).first();
    return r ? json({ tour: pub(r) }) : json({ error: "Tur tidak ditemukan." }, 404);
  }
  if (m === "DELETE") {
    const r = await env.DB.prepare("DELETE FROM st_tours WHERE id=?").bind(id).run();
    return r.meta && r.meta.changes === 0 ? json({ error: "Tur tidak ditemukan." }, 404) : json({ ok: true });
  }
  if (m === "PUT") {
    const b = await req.json().catch(() => ({})), ttl = s(b.title, 120);
    if (!ttl) return json({ error: "Isi judul tur." }, 400);
    const spots = JSON.stringify(cleanSpots(b.spots)), t = new Date().toISOString(), cat = s(b.cat, 60), shown = b.pub ? 1 : 0;
    let r;
    if (b.image != null) {
      const img = String(b.image), iw = Math.round(Number(b.iw)), ih = Math.round(Number(b.ih));
      if (!IMG_RE.test(img) || !(iw > 0 && ih > 0 && iw <= 4000 && ih <= 8000)) return json({ error: "Screenshot tidak terbaca. Pilih file gambar (PNG, JPG, atau WebP)." }, 400);
      if (img.length > MAX_IMAGE) return json({ error: "Screenshot terlalu besar. Pakai gambar yang lebih kecil." }, 413);
      r = await env.DB.prepare("UPDATE st_tours SET title=?, cat=?, pub=?, spots=?, image=?, iw=?, ih=?, updated_by=?, updated_at=? WHERE id=?").bind(ttl, cat, shown, spots, img, iw, ih, me.u, t, id).run();
    } else r = await env.DB.prepare("UPDATE st_tours SET title=?, cat=?, pub=?, spots=?, updated_by=?, updated_at=? WHERE id=?").bind(ttl, cat, shown, spots, me.u, t, id).run();
    return r.meta && r.meta.changes === 0 ? json({ error: "Tur tidak ditemukan." }, 404) : json({ ok: true, updated_at: t });
  }
  return json({ error: "Tidak ditemukan" }, 404);
}

const notFound = () => new Response("Tur tidak ditemukan.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
async function publicRoute(req, env, u) {
  // kolom cat / pub bisa belum ada kalau editor belum pernah dibuka setelah pembaruan
  if (u.pathname === "/menu" || u.pathname === "/menu/") {
    await ensure(env);
    return new Response(await home(env), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60", "x-robots-tag": "noindex" } });
  }
  const [, kind, id] = u.pathname.match(/^\/(v|img)\/([0-9a-f-]{36})$/) || [];
  if (!kind) return null;
  if (kind === "img") {
    const r = await env.DB.prepare("SELECT image FROM st_tours WHERE id=?").bind(id).first();
    const mm = r && r.image && r.image.match(/^data:(image\/[a-z]+);base64,(.*)$/);
    if (!mm) return notFound();
    // alamat gambar membawa ?v=<updated_at>, jadi boleh disimpan lama; tanpa ?v disimpan sebentar saja
    // Buffer (nodejs_compat): dekode base64 bawaan, cepat untuk batas CPU 10 ms paket gratis
    return new Response(Buffer.from(mm[2], "base64"), { headers: { "content-type": mm[1], "cache-control": u.searchParams.has("v") ? "public, max-age=31536000, immutable" : "public, max-age=60" } });
  }
  const r = await env.DB.prepare("SELECT * FROM st_tours WHERE id=?").bind(id).first();
  if (!r) return notFound();
  return new Response(view(env, r), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60", "x-robots-tag": "noindex" } });
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (!HUBSSO.ready(env)) return HUBSSO.notReady();
    try {
      if (req.method === "GET") { const p = await publicRoute(req, env, u); if (p) return p; }
      const tk = await HUBSSO.ticket(req, env); if (tk) return tk;
      if (u.pathname === "/login") return HUBSSO.login(req, env, "/");
      if (u.pathname === "/logout") return HUBSSO.logout(env);
      // peran editor datang dari Tool Hub; admin hub selalu admin di sini
      const hu = await HUBSSO.user(req, env), hr = hu ? (hu.adm ? "admin" : hu.a) : null;
      const me = hu && ROLES.includes(hr) ? { u: hu.u || hu.e, name: hu.n || hu.u || hu.e, role: hr } : null;
      // permintaan yang mengubah data hanya dari halaman ini sendiri (cookie sesi bisa terkirim dari dalam bingkai Tool Hub)
      if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && !HUBSSO.sameOrigin(req)) return json({ error: "Permintaan ditolak." }, 403);
      if (u.pathname === "/" || u.pathname === "/index.html") {
        if (!me) return HUBSSO.login(req, env);
        await ensure(env);
        return new Response(page(env, me), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "content-security-policy": HUBSSO.frame(env), "x-robots-tag": "noindex" } });
      }
      if (u.pathname.startsWith("/api/")) {
        if (!me) return json({ error: "Sesi habis. Muat ulang halaman." }, 401);
        await ensure(env);
        return await api(req, env, u, me);
      }
      return new Response("Tidak ditemukan", { status: 404 });
    } catch (e) {
      if (/no such table/i.test(e.message)) return notFound();
      if (/daily row write limit/i.test(e.message)) return json({ error: "Kuota tulis database harian (paket gratis Cloudflare) sudah habis. Data tetap bisa dilihat; perubahan bisa disimpan lagi setelah pukul 07.00 WIB." }, 503);
      return json({ error: "Gagal: " + e.message }, 500);
    }
  },
};
