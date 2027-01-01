/* Rules coach — the teaching relay.
 *
 * A Cloudflare Worker whose only job is to hold the Anthropic key, exactly as
 * storyteller/worker/worker.js holds the Azure one. The app is a page anyone
 * can read, so the key can never live in it: the page sends the rulebook it
 * already has in the phone, this Worker asks Claude, and the key stays here
 * as a secret.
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

import Anthropic from '@anthropic-ai/sdk';

const ALLOWED_ORIGINS = [
  'https://smao41-online.github.io',
  'http://localhost:8755'            // the test server; harmless, remove if you like
];

const MODEL = 'claude-opus-5-6';
const MAX_CHARS = 400000;            // ~120k tokens; a 20-page rulebook is ~40k chars
const MIN_CHARS = 400;               // below this there is nothing to summarise

const cors = origin => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  'Vary': 'Origin'
});

/* The shape the answer has to have. Every claim carries the page it came from,
   because a summary the reader cannot check against the book is worse than no
   summary: see invariant 2. `page` is required everywhere, and the app checks
   each one against its own index before it shows the card. */
const step = {
  type: 'object', additionalProperties: false,
  required: ['text', 'page'],
  properties: {
    text: { type: 'string' },
    page: { type: 'integer' }
  }
};

const SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['game', 'players', 'goal', 'setup', 'flow', 'turn', 'end', 'watch',
             'jargon', 'missing'],
  properties: {
    game: { type: 'string' },
    /* null when the rulebook does not print it — never a guess */
    players: { type: ['string', 'null'] },
    goal: step,
    setup: { type: 'array', items: step },
    flow: step,
    turn: { type: 'array', items: step },
    end: step,
    watch: { type: 'array', items: step },
    jargon: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['term', 'text', 'page'],
        properties: {
          term: { type: 'string' },
          text: { type: 'string' },
          page: { type: 'integer' }
        }
      }
    },
    missing: { type: 'array', items: { type: 'string' } }
  }
};

const LANGS = {
  cs: { name: 'Czech', plurals:
    'Czech plurals are 1 / 2–4 / 5+ — "3 hráči", "5 hráčů", "3 karty", "5 karet". Get them right.' },
  en: { name: 'English', plurals: '' }
};

const system = lang => `You are teaching a board game to someone who has never played a modern board game before. They have the rulebook in front of them in an app, and your summary sits beside it.

Write in ${LANGS[lang].name}. The rulebook may be in a different language; translate what you need. ${LANGS[lang].plurals}

The rules are below, page by page, each page marked "=== page N ===". That is the only thing you know about this game. You may not use anything you remember about it from anywhere else, and you may not fill a gap with what games usually do.

Every field that takes a page number takes the page you actually read the claim on. If a claim spans two pages, give the one where it starts. Never give a page you did not read it on.

If the rulebook does not answer something a new player needs — how many players, how long it takes, how setup starts, how the game ends — do not work it out and do not guess. Name the gap in "missing", as a short sentence in ${LANGS[lang].name}, and leave the field it belongs to as the nearest thing the book does say.

How to write it:

- "goal" — how a player wins, in one or two sentences. This is the first thing a new player needs and most rulebooks bury it.
- "setup" — the steps to lay the game out, in the order they are done, each one a single instruction someone can carry out without reading further. Split a crowded paragraph into several steps. Say where things go and who gets what.
- "flow" — how the game is structured above the level of one turn: rounds, phases, how play passes, how many turns there are. Two or three sentences.
- "turn" — what a player may actually do when it is their turn, one entry per choice or step. If the turn is "do one of these", say so in the first entry.
- "end" — what triggers the end of the game and how the winner is decided, including the tie-break if the book gives one.
- "watch" — the rules a beginner gets wrong: exceptions, limits, things the rulebook states once in passing, and anything the rulebook itself calls out. Up to six, fewer if the book is simple. These are the ones that matter most, so be exact.
- "jargon" — the game's own terms that a new player will not know, each explained in one sentence. Up to eight. Skip ordinary words.

Plain language throughout. No board-gaming vocabulary the rulebook has not itself introduced — if you use a term, it is in "jargon". Short sentences. Do not pad, do not repeat the rulebook's own flavour text, and do not add advice on how to play well: this is how the game works, not how to win it.`;

const ndjson = obj => new TextEncoder().encode(JSON.stringify(obj) + '\n');

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin') || '';
    const ok = ALLOWED_ORIGINS.includes(origin);

    if (request.method === 'OPTIONS')
      return new Response(null, { status: ok ? 204 : 403, headers: ok ? cors(origin) : {} });

    if (request.method === 'GET')
      return new Response('Rules coach teaching relay. POST {lang, title, pages:[{n,text}]}.',
        { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

    if (request.method !== 'POST') return new Response('POST only', { status: 405 });
    if (!ok) return new Response('origin not allowed', { status: 403 });

    const fail = (status, code, detail) => new Response(
      JSON.stringify({ error: code, detail: detail || '' }),
      { status: status, headers: { ...cors(origin), 'Content-Type': 'application/json' } });

    if (!env.ANTHROPIC_API_KEY)
      return fail(500, 'not-configured', 'set ANTHROPIC_API_KEY with: npx wrangler secret put ANTHROPIC_API_KEY');

    let body;
    try { body = await request.json(); } catch (e) { return fail(400, 'bad-json'); }

    const lang = body.lang === 'en' ? 'en' : 'cs';
    const title = String(body.title || '').slice(0, 200);
    const pages = Array.isArray(body.pages) ? body.pages : [];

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
      new TextEncoder().encode(MODEL + '|' + lang + '|' + book));
    const hash = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
    const key = new Request('https://teach.cache/' + hash, { method: 'GET' });
    const cache = caches.default;
    /* A hit answers in the same NDJSON the slow path does — one wire format,
       so the app has one thing to read. Answering a cache hit as plain JSON
       was a bug: the app would read no `done` line and report no answer. */
    const hit = await cache.match(key);
    if (hit) {
      const h = new Headers({ ...cors(origin),
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-store' });
      h.set('X-Relay-Cache', 'hit');
      return new Response(hit.body, { headers: h });
    }

    /* ANTHROPIC_BASE_URL is optional and not a secret: set it in wrangler.toml
       to route through a Cloudflare AI Gateway (logging, caching, spend caps)
       instead of calling the API directly. Left unset, the SDK's own default
       is used. */
    const client = new Anthropic({
      apiKey: env.ANTHROPIC_API_KEY,
      baseURL: env.ANTHROPIC_BASE_URL || undefined
    });

    /* NDJSON out: a `tick` a second while Claude works, then one final line —
       `done` with the summary, or `error` with why not. */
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

        const stream = client.beta.messages.stream({
          model: MODEL,
          max_tokens: 16000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          thinking: { type: 'adaptive' },
          output_config: { effort: 'high', format: { type: 'json_schema', schema: SCHEMA } },
          system: system(lang),
          messages: [{
            role: 'user',
            content: [
              { type: 'text',
                text: 'Rulebook' + (title ? ' — ' + title : '') + '\n\n' + book,
                cache_control: { type: 'ephemeral' } },
              { type: 'text', text: 'Teach me this game.' }
            ]
          }]
        });

        const msg = await stream.finalMessage();
        clearInterval(ticker); ticker = null;

        /* Check how it stopped before reading a word of it. A response that
           hit one of these is not a worse summary, it is not a summary. */
        if (msg.stop_reason === 'refusal')
          throw new Error('refused: ' + ((msg.stop_details && msg.stop_details.category) || '?'));
        if (msg.stop_reason === 'schema_enforcement_failed')
          throw new Error('the answer never matched the required shape — try again');
        if (msg.stop_reason === 'max_tokens')
          throw new Error('the rulebook is too long for one answer');

        const text = msg.content.filter(b => b.type === 'text').map(b => b.text).pop() || '';
        let teach;
        try { teach = JSON.parse(text); }
        catch (e) { throw new Error('the answer was not readable JSON'); }

        const out = JSON.stringify({
          ok: true, teach: teach, model: msg.model, lang: lang,
          usage: {
            in: msg.usage.input_tokens || 0,
            cached: msg.usage.cache_read_input_tokens || 0,
            out: msg.usage.output_tokens || 0
          }
        });
        const done = ndjson({ t: 'done', body: out });
        ctx.waitUntil(cache.put(key, new Response(done, {
          headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8',
                     'Cache-Control': 'public, max-age=2592000' } })));
        await w.write(done);
      } catch (err) {
        if (ticker) clearInterval(ticker);
        /* typed first, so the app can say something true about what went wrong */
        let code = 'relay', detail = String(err && err.message || err);
        if (err instanceof Anthropic.AuthenticationError) { code = 'key'; detail = 'the relay key was refused'; }
        else if (err instanceof Anthropic.RateLimitError) { code = 'busy'; detail = 'rate limited — try again in a minute'; }
        else if (err instanceof Anthropic.BadRequestError) { code = 'request'; }
        else if (err instanceof Anthropic.APIError) { code = 'api-' + err.status; }
        await w.write(ndjson({ t: 'error', code: code, detail: detail.slice(0, 300) }))
          .catch(() => {});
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
