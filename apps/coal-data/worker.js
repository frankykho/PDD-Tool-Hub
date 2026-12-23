// Data Batubara — Cloudflare Worker: portal data batubara Indonesia (HBA, emiten, ekspor, katalis, cuaca tambang,
// kalkulator royalti & DMO) dari artifact Claude, disajikan di dalam dashboard Tool Hub.
// Login lewat Tool Hub (app "coal"). Secret: SSO_SECRET (sama dengan Tool Hub).
// - "/"  -> halaman (hanya di dalam dashboard Tool Hub, semua yang punya akses bisa membaca)
// Semua angka tertulis di page.html (const DATA). update.mjs (workflow coal-data.yml, tiap pagi) memperbarui sebagian lalu deploy.
import { themeHead } from "../../shared/theme.js";
import PAGE from "./page.html";

/* =========================================================
   LOGIN LEWAT TOOL HUB (sama dengan Product Tracker)
   ========================================================= */
const HUBSSO = (() => {
  const APP = "coal", COOKIE = "hub_" + APP, HOURS = 2, te = new TextEncoder();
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

// tema terang / gelap ikut Tool Hub (halaman sudah memakai :root[data-theme]); dibuka langsung -> pindah ke tab-nya di hub
// Gaya Tool Hub (warna hijau, Inter, kartu kaca, tema terang/gelap). Dipasang di akhir <body> karena page.html (dari artifact)
// juga punya <style> di dalam body; aturan di sini harus datang belakangan supaya menang. Isi & JS halaman tidak diubah.
const LIGHT = "--bg:#edf3ef;--field:#fff;--ink:#17251d;--soft:#5b6d62;--line:#dfe8e2;--ember:#1f7a4d;--coal:#fff;--bar:#8fa497;--r1:#dbe8f1;--r2:#a3c6de;--r3:#2c6793;--r3t:#fff;color-scheme:light";
const DARK = "--bg:#0f1512;--field:#17201b;--ink:#e8efe9;--soft:#a3b0a8;--line:#29352e;--ember:#4fc285;--coal:#17201b;--bar:#55685c;--r1:#24394a;--r2:#30597a;--r3:#86bfe6;--r3t:#0f1512;color-scheme:dark";
export const HUB_CSS = `:root,:root[data-theme=light]{${LIGHT}}:root[data-theme=dark]{${DARK}}@media (prefers-color-scheme:dark){:root[data-theme=system]{${DARK}}}
html[data-theme]{background:var(--hg-base)}body{background:transparent;font:14px/1.55 Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;padding:0 0 40px}
html[data-theme] body::before{content:"";position:fixed;inset:0;z-index:-1;background:var(--hg-mesh)}
h1,h2{font-stretch:normal;font-weight:800;letter-spacing:-.2px}h1{font-size:clamp(22px,2.6vw,30px)}h2{font-size:clamp(18px,2vw,24px)}h3{font-weight:800}
.band,.band.field,.band.dark,.hero{width:calc(100% - 32px);max-width:1280px;margin:16px auto 0;padding:clamp(18px,2.4vw,28px);border-radius:var(--hg-r-lg,18px);color:var(--ink);
  background:var(--hg-solid,var(--field));border:1px solid var(--hg-edge,var(--line));box-shadow:var(--hg-hl,none),var(--hg-shadow,none)}
.in{max-width:none}.hero .note,.dark .note,.figs span{color:var(--soft)}#cuaca{padding-top:clamp(18px,2.4vw,28px)}#cuaca>.in{border-top:0;padding-top:0}
.nv{position:sticky;top:0;z-index:5;background:var(--hg-float,var(--field));border-bottom:1px solid var(--hg-edge,var(--line));backdrop-filter:var(--hg-blur);-webkit-backdrop-filter:var(--hg-blur)}
.nv a{color:var(--soft);font-weight:600}.nv a:hover{color:var(--ink)}.nv a[aria-current]{color:var(--ink);font-weight:800;box-shadow:inset 0 -3px var(--ember)}.nv .hm{color:var(--ink);font-weight:800}
button,select,input{border-radius:10px;min-height:40px;padding:8px 12px;background:var(--field);border-color:var(--line);font-weight:600}
.hero button{background:var(--field);border-color:var(--line);color:var(--ink)}
button[aria-pressed=true],.hero button[aria-pressed=true]{background:var(--ember);border-color:var(--ember);color:#fff}
.bars i,#emiten .bars div i,.pg .tr i{background:var(--bar)}.bars:not(#emb) div:first-child i{background:var(--ember)}:focus-visible{outline-color:var(--ember)}.wx th:first-child,.wx td:first-child{background:var(--hg-solid,var(--field))}`;
const page = (env) => PAGE.replace("</head>", () => `<script>${HUBSSO.onlyInHub(env)}</script>${themeHead("")}</head>`).replace("</body>", () => `<style id="hub-look">${HUB_CSS}</style></body>`);

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (!HUBSSO.ready(env)) return HUBSSO.notReady();
    const tk = await HUBSSO.ticket(req, env); if (tk) return tk;
    if (u.pathname === "/login") return HUBSSO.login(req, env, "/");
    if (u.pathname === "/logout") return HUBSSO.logout(env);
    if (u.pathname !== "/" && u.pathname !== "/index.html") return new Response("Tidak ditemukan", { status: 404 });
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Metode tidak didukung", { status: 405 });
    if (!(await HUBSSO.user(req, env))) return HUBSSO.login(req, env);
    return new Response(page(env), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "content-security-policy": HUBSSO.frame(env), "x-robots-tag": "noindex" } });
  },
};
