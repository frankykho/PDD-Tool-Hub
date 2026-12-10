// Panggilan AI bersama (Edukasi Studio, Market Recap, Content Insight, Competitor): Claude kalau secret ANTHROPIC_API_KEY ada,
// lalu Gemini kalau secret GEMINI_API_KEY ada (gratis), lalu Groq kalau secret GROQ_API_KEY ada (gratis),
// selain itu / bila semuanya gagal: Workers AI (binding AI di wrangler.jsonc).
// Mengembalikan { text, model }; kegagalan yang pantas ditampilkan ke pengguna = AiError.
//
//   import { ai, AiError } from "../../shared/ai.js";
//   const { text } = await ai(env, system, user, maxTokens, "claude-opus-5-5");
export class AiError extends Error {}

function pickText(r) {
  if (typeof r === 'string') return r;
  if (!r) return '';
  if (typeof r.response === 'string') return r.response;
  if (r.choices && r.choices[0]) return (r.choices[0].message && r.choices[0].message.content) || r.choices[0].text || '';
  if (Array.isArray(r.output)) return r.output.filter(o => o.type === 'message').flatMap(o => o.content || []).map(c => c.text || '').join('');
  if (r.result) return pickText(r.result);
  return '';
}
const cleanAi = s => String(s || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[\s\S]*?assistantfinal/, '').trim();

// Gemini API (paket gratis Google AI Studio, secret GEMINI_API_KEY). Model dicoba berurutan: model yang tidak tersedia
// di paket gratis / kuotanya habis (404/403/429) dilewati ke model berikutnya. null = semua gagal -> pakai Workers AI.
export const GEMINI_MODELS = ['gemini-3.6-flash', 'gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'];
async function gemini(env, system, user, maxTokens, opts = {}) {
  const models = [...new Set([env.GEMINI_MODEL, ...GEMINI_MODELS].filter(Boolean))];
  const errs = [];
  for (const m of models) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST',
        headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'content-type': 'application/json' },
        // model "thinking" memakai sebagian token output untuk berpikir, jadi diberi ruang lebih
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { maxOutputTokens: maxTokens + 4000, temperature: opts.temperature ?? 0.8, ...(opts.json ? { responseMimeType: 'application/json' } : {}) } }), signal: AbortSignal.timeout(90000) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { errs.push(`${m}: ${(j.error && (j.error.status || j.error.message)) || 'HTTP ' + r.status}`); continue; }
      const c = (j.candidates || [])[0] || {};
      const text = cleanAi(((c.content && c.content.parts) || []).filter(p => !p.thought).map(p => p.text || '').join(''));
      if (text.length > 40) return { text, model: m };
      errs.push(`${m}: jawaban kosong (${c.finishReason || (j.promptFeedback && j.promptFeedback.blockReason) || '?'})`);
    } catch (e) { errs.push(`${m}: ${e && e.message || e}`); }
  }
  console.log('Gemini gagal, pindah ke Workers AI: ' + errs.join('; '));
  return null;
}

// Groq (paket gratis console.groq.com, secret GROQ_API_KEY): API gaya OpenAI. Batas gratis per model ±1.000 permintaan & 200 ribu
// token per hari, 8 ribu token per menit; model yang ditolak (404/413/429/400 model_decommissioned) dilewati. null = semua gagal.
export const GROQ_MODELS = ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'openai/gpt-oss-20b'];
async function groq(env, system, user, maxTokens, opts = {}) {
  const models = [...new Set([env.GROQ_MODEL, ...GROQ_MODELS].filter(Boolean))];
  const errs = [];
  for (const m of models) {
    try {
      const oss = /gpt-oss/.test(m);
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST',
        headers: { authorization: 'Bearer ' + env.GROQ_API_KEY, 'content-type': 'application/json' },
        // gpt-oss berpikir dulu (reasoning terpisah dari jawaban); "low" supaya token per menit paket gratis cukup
        body: JSON.stringify({ model: m, messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
          max_completion_tokens: oss ? maxTokens + 1500 : maxTokens, ...(oss ? { reasoning_effort: 'low' } : {}),
          ...(opts.temperature != null ? { temperature: opts.temperature } : {}), ...(opts.json ? { response_format: { type: 'json_object' } } : {}) }),
        signal: AbortSignal.timeout(90000) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { errs.push(`${m}: ${(j.error && (j.error.code || j.error.message)) || 'HTTP ' + r.status}`); continue; }
      const text = cleanAi(pickText(j));
      if (text.length > 40) return { text, model: m };
      errs.push(`${m}: jawaban kosong (${(j.choices && j.choices[0] && j.choices[0].finish_reason) || '?'})`);
    } catch (e) { errs.push(`${m}: ${e && e.message || e}`); }
  }
  console.log('Groq gagal, pindah ke Workers AI: ' + errs.join('; '));
  return null;
}

/** Baca gambar (mis. screenshot): images = [{ mime, b64 }]. Urutan: Claude (ANTHROPIC_API_KEY) -> Gemini (GEMINI_API_KEY)
 *  -> Workers AI (model vision). Groq tidak dipakai untuk gambar. Hasil { text, model }; semua gagal = AiError. */
export const VISION_MODELS = ['@cf/meta/llama-4-scout-17b-16e-instruct', '@cf/google/gemma-3-12b-it'];
/** Indeks paling banyak n dari len: pertama, terakhir, dan sisanya merata di antaranya (urutan tetap). */
export function pickIndex(len, n) {
  if (len <= n) return Array.from({ length: len }, (_, i) => i);
  return [...new Set(Array.from({ length: n }, (_, i) => Math.round(i * (len - 1) / (n - 1))))];
}
export function pickImages(images, n) { return pickIndex(images.length, n).map((i) => images[i]); }
// opts: json = Gemini menjawab JSON murni; localMax = batas gambar untuk Workers AI (model kecil, mudah gagal dengan banyak gambar);
// localText(idx) = teks pengganti bila Workers AI hanya menerima sebagian gambar (hasil lalu membawa picked: idx)
export async function aiVision(env, system, text, images, maxTokens, model = env.CLAUDE_MODEL || 'claude-sonnet-5-5', opts = {}) {
  if (env.ANTHROPIC_API_KEY) {
    const content = [...images.map((im) => ({ type: 'image', source: { type: 'base64', media_type: im.mime, data: im.b64 } })), { type: 'text', text }];
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: 'user', content }] }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new AiError('Claude API: ' + ((j.error && j.error.message) || 'HTTP ' + r.status));
    return { text: (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim(), model: j.model || model };
  }
  const errs = [];
  if (env.GEMINI_API_KEY) {
    for (const m of [...new Set([env.GEMINI_MODEL, ...GEMINI_MODELS].filter(Boolean))]) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST',
          headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'content-type': 'application/json' },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [...images.map((im) => ({ inline_data: { mime_type: im.mime, data: im.b64 } })), { text }] }],
            generationConfig: { maxOutputTokens: maxTokens + 4000, temperature: 0.2, ...(opts.json ? { responseMimeType: 'application/json' } : {}) } }), signal: AbortSignal.timeout(90000) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { errs.push(`${m}: ${(j.error && (j.error.status || j.error.message)) || 'HTTP ' + r.status}`); continue; }
        const c = (j.candidates || [])[0] || {};
        const out = cleanAi(((c.content && c.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || '').join(''));
        if (out) return { text: out, model: m };
        errs.push(`${m}: jawaban kosong`);
      } catch (e) { errs.push(`${m}: ${e && e.message || e}`); }
    }
  }
  if (!env.AI) throw new AiError('AI pembaca gambar tidak tersedia: ' + (errs.join('; ') || 'tidak ada key/binding AI'));
  const idx = pickIndex(images.length, opts.localMax || images.length), picked = idx.length < images.length ? idx : null;
  const content = [{ type: 'text', text: picked && opts.localText ? opts.localText(idx) : text }, ...idx.map((i) => images[i]).map((im) => ({ type: 'image_url', image_url: { url: `data:${im.mime};base64,${im.b64}` } }))];
  for (const m of VISION_MODELS) {
    try {
      const out = cleanAi(pickText(await env.AI.run(m, { messages: [{ role: 'system', content: system }, { role: 'user', content }], max_tokens: maxTokens })));
      if (out) return { text: out, model: m.replace('@cf/', ''), ...(picked ? { picked } : {}) };
      errs.push(`${m}: jawaban kosong`);
    } catch (e) {
      const msg = e && e.message || String(e);
      if (/4006|neuron|allocation|quota/i.test(msg)) throw new AiError('Kuota AI gratis hari ini sudah habis. Kuota terisi lagi pukul 07.00 WIB.');
      errs.push(`${m}: ${msg}`);
    }
  }
  throw new AiError('AI gagal membaca gambar: ' + errs.join('; '));
}

/** Urutan penyedia: Claude (ANTHROPIC_API_KEY) -> Gemini (GEMINI_API_KEY, gratis) -> Groq (GROQ_API_KEY, gratis)
 *  -> Workers AI (binding AI, gratis 10.000 neuron/hari).
 *  opts: temperature (bawaan: model masing-masing; Gemini 0.8), json = Gemini menjawab JSON murni (untuk ekstraksi data). */
export async function ai(env, system, user, maxTokens, model = env.CLAUDE_MODEL || 'claude-sonnet-5-5', opts = {}) {
  if (env.ANTHROPIC_API_KEY) {
    // fallbacks "default": kalau model menolak (refusal), API mengulang di model cadangan dalam panggilan yang sama
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'anthropic-beta': 'server-side-fallback-2026-07-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: maxTokens, fallbacks: 'default', system, messages: [{ role: 'user', content: user }], ...(opts.temperature != null ? { temperature: opts.temperature } : {}) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new AiError('Claude API: ' + ((j.error && j.error.message) || 'HTTP ' + r.status));
    if (j.stop_reason === 'refusal') throw new AiError('Claude menolak permintaan ini.');
    return { text: (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim(), model: j.model || model };
  }
  if (env.GEMINI_API_KEY) { const g = await gemini(env, system, user, maxTokens, opts); if (g) return g; }
  if (env.GROQ_API_KEY) { const g = await groq(env, system, user, maxTokens, opts); if (g) return g; }
  if (!env.AI) throw new AiError('Binding Workers AI (nama: AI) belum dipasang di worker ini.');
  const models = [env.AI_MODEL || '@cf/openai/gpt-oss-120b', '@cf/meta/llama-3.3-70b-instruct-fp8-fast'];
  let last = '';
  for (const m of [...new Set(models)]) {
    try {
      // model "reasoning" (gpt-oss) memakai sebagian token untuk berpikir, jadi diberi ruang lebih
      const r = await env.AI.run(m, { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: /gpt-oss/.test(m) ? maxTokens + 3000 : maxTokens, ...(opts.temperature != null ? { temperature: opts.temperature } : {}) });
      const text = cleanAi(pickText(r));
      if (text.length > 40) return { text, model: m.replace('@cf/', '') };
      last = 'jawaban kosong dari ' + m;
    } catch (e) {
      last = e && e.message || String(e);
      if (/4006|neuron|allocation|quota/i.test(last)) throw new AiError('Kuota AI gratis hari ini sudah habis. Kuota terisi lagi pukul 07.00 WIB.');
    }
  }
  throw new AiError('AI gagal menjawab: ' + last);
}
