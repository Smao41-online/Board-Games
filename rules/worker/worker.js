/* Rules coach — the teaching relay.
 *
 * A Cloudflare Worker whose only job is to hold the model key, exactly as
 * storyteller/worker/worker.js holds the Azure one. The app is a page anyone
 * can read, so the key can never live in it: the page sends the rulebook it
 * already has in the phone, this Worker asks the model, and the key stays
 * here as a secret.
 *
 * Which model provider runs it is a setting — see providers.js. The default
 * is Google AI Studio, which needs a Google account and nothing else.
 *
 * Deploy: see README.md next to this file — npm install and three commands.
 *
 * It does as little as it can, because everything it accepts is something a
 * stranger could send once the URL is known:
 *   · only POST, only from the origins listed below
 *   · the rulebook is capped, and a book that is mostly empty is refused
 *   · the prompt lives here, not in the page, so it cannot be rewritten by
 *     whoever finds the URL — the caller chooses the language and nothing else
 *   · the answer is cached by content, so asking twice for the same rulebook
 *     in the same language costs nothing the second time
 *
 * Why it streams: a 20-page rulebook at high effort takes a minute or more,
 * and a minute of silence is how a phone connection dies. The Worker writes a
 * line of NDJSON every second while it waits, so the socket stays busy and the
 * app can show progress instead of a spinner that might mean nothing.
 */

import { PROVIDERS } from './providers.js';
import { SCHEMA, ASK_SCHEMA, system, askSystem, block, teachTail, askTail }
  from './teach.js';

const ALLOWED_ORIGINS = [
  'https://smao41-online.github.io',
  'http://localhost:8755'            // the test server; harmless, remove if you like
];

const MAX_CHARS = 400000;            // a 20-page rulebook is ~40k chars
const MIN_CHARS = 400;               // below this there is nothing to summarise
const MAX_Q = 500;                   // a question, not an essay

const cors = origin => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  'Vary': 'Origin'
});

const ndjson = obj => new TextEncoder().encode(JSON.stringify(obj) + '\n');

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin') || '';
    const ok = ALLOWED_ORIGINS.includes(origin);

    if (request.method === 'OPTIONS')
      return new Response(null, { status: ok ? 204 : 403, headers: ok ? cors(origin) : {} });

    if (request.method === 'GET')
      return new Response('Rules coach relay. POST {lang, title, pages:[{n,text}], ' +
        'mode:"teach"|"ask", question}.',
        { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

    if (request.method !== 'POST') return new Response('POST only', { status: 405 });
    if (!ok) return new Response('origin not allowed', { status: 403 });

    const fail = (status, code, detail) => new Response(
      JSON.stringify({ error: code, detail: detail || '' }),
      { status: status, headers: { ...cors(origin), 'Content-Type': 'application/json' } });

    const provider = PROVIDERS[env.PROVIDER || 'gemini'];
    if (!provider)
      return fail(500, 'not-configured',
        'PROVIDER must be one of: ' + Object.keys(PROVIDERS).join(', '));
    if (!env[provider.keyVar])
      return fail(500, 'not-configured',
        'set ' + provider.keyVar + ' with: npx wrangler secret put ' + provider.keyVar);
    const model = env.MODEL || provider.defaultModel;

    let body;
    try { body = await request.json(); } catch (e) { return fail(400, 'bad-json'); }

    const lang = body.lang === 'en' ? 'en' : 'cs';
    const title = String(body.title || '').slice(0, 200);
    const pages = Array.isArray(body.pages) ? body.pages : [];
    const mode = body.mode === 'ask' ? 'ask' : 'teach';
    const question = String(body.question || '').trim().slice(0, MAX_Q);
    if (mode === 'ask' && question.length < 3) return fail(400, 'no-question');

    let book = '';
    for (const p of pages) {
      const txt = String(p && p.text || '').trim();
      if (!txt) continue;
      book += '=== page ' + (Number(p.n) || 0) + ' ===\n' + txt + '\n\n';
      if (book.length > MAX_CHARS) { book = book.slice(0, MAX_CHARS); break; }
    }
    if (book.length < MIN_CHARS) return fail(400, 'too-little-text');

    /* Cloudflare's own cache: the same rulebook in the same language is free
       the second time, which is what a reinstall or a second phone costs. */
    const digest = await crypto.subtle.digest('SHA-256',
      new TextEncoder().encode(model + '|' + lang + '|' + mode + '|' + question +
        '|' + book));
    const hash = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
    const key = new Request('https://teach.cache/' + hash, { method: 'GET' });
    const cache = caches.default;

    /* A hit answers in the same NDJSON the slow path does — one wire format,
       so the app has one thing to read. Answering a cache hit as plain JSON
       was a bug: the app read no `done` line and reported no answer. */
    const hit = await cache.match(key);
    if (hit) {
      const h = new Headers({ ...cors(origin),
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-store' });
      h.set('X-Relay-Cache', 'hit');
      return new Response(hit.body, { headers: h });
    }

    /* NDJSON out: a `tick` a second while the model works, then one final
       line — `done` with the summary, or `error` with why not. */
    const { readable, writable } = new TransformStream();
    const w = writable.getWriter();

    const run = async () => {
      let ticker = null;
      try {
        const started = Date.now();
        await w.write(ndjson({ t: 'tick', s: 0 }));   /* first byte straight away */
        ticker = setInterval(() => {
          w.write(ndjson({ t: 'tick', s: Math.round((Date.now() - started) / 1000) }))
            .catch(() => {});
        }, 1000);

        /* The mode decides the prompt and the shape; the provider is told
           neither, and only ever sees a system prompt, a rulebook block, a
           tail and a schema. A third mode is three lines here. */
        const res = await provider.run(env, {
          model: model,
          system: mode === 'ask' ? askSystem(lang) : system(lang),
          book: block(title, book),
          tail: mode === 'ask' ? askTail(question) : teachTail,
          schema: mode === 'ask' ? ASK_SCHEMA : SCHEMA
        });
        clearInterval(ticker); ticker = null;

        let got;
        try { got = JSON.parse(res.text); }
        catch (e) { throw Object.assign(new Error('the answer was not readable JSON'),
          { code: 'shape' }); }

        const out = JSON.stringify(mode === 'ask'
          ? { ok: true, ask: got, question: question, model: res.model,
              lang: lang, usage: res.usage }
          : { ok: true, teach: got, model: res.model, lang: lang,
              usage: res.usage });
        const done = ndjson({ t: 'done', body: out });
        ctx.waitUntil(cache.put(key, new Response(done, {
          headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8',
                     'Cache-Control': 'public, max-age=2592000' } })));
        await w.write(done);
      } catch (err) {
        if (ticker) clearInterval(ticker);
        await w.write(ndjson({ t: 'error',
          code: (err && err.code) || 'relay',
          detail: String(err && err.message || err).slice(0, 300) })).catch(() => {});
      } finally {
        await w.close().catch(() => {});
      }
    };

    ctx.waitUntil(run());

    return new Response(readable, {
      headers: { ...cors(origin),
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Relay-Cache': 'miss' }
    });
  }
};
