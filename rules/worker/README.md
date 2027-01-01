# The teaching relay

The app writes its own summary of a rulebook — setup, how a turn goes, what
beginners get wrong — and that is the one thing in it that needs a model. A
model needs a key, and **the key can never be in the app**: the page is public
and anyone can read it.

So the key lives here, in a Cloudflare Worker, exactly as the Story teller
app's speech key lives in `storyteller/worker/worker.js`. The phone sends the
rulebook text it already has, the Worker asks Claude, and the key never leaves
Cloudflare.

This folder is **not published**. The deploy workflow deletes it from the copy
it puts on the site, along with every PDF.

## Deploying it

You need a Cloudflare account (the free plan is enough) and an Anthropic API
key from <https://platform.claude.com>.

```bash
cd rules/worker
npm install
npx wrangler login                            # opens a browser; once per machine
npx wrangler secret put ANTHROPIC_API_KEY     # paste the key; it is never written to disk here
npm run deploy
```

`npm run check` builds it without deploying, if you want to see it compile
first. The bundle is about 240 kB gzipped.

`wrangler deploy` prints a URL ending in `.workers.dev`. Open the app, go to
**O aplikaci / About**, paste it into **Relay pro shrnutí**, and press Uložit.
That address is all the phone stores — no key, no account.

To check it is alive, open the URL in a browser: it answers with one line of
text saying what it is.

## Trying it before you spend anything

`npm run dev` runs the Worker on your own machine at `http://localhost:8787`.
Put that address into the app's **Relay** field and the whole path works, with
real calls to the API. To drive it without touching the API at all, point it
at a stub:

```bash
npx wrangler dev --var ANTHROPIC_BASE_URL:http://127.0.0.1:8799 \
                 --var ANTHROPIC_API_KEY:anything
```

`ANTHROPIC_BASE_URL` is an ordinary variable, not a secret. Its real use is a
**Cloudflare AI Gateway** in front of the API, which gets you request logs,
caching and a spend cap; the commented line in `wrangler.toml` is the shape.

## What it costs

One summary is one reading of the rulebook. A 20-page rulebook is roughly
10,000 tokens in and 2,000 out, which on Claude Opus 5.6 is a few cents. The
app writes a summary only when you tap the button, keeps it in the phone
afterwards, and the Worker caches the answer by content for a month — so the
same rulebook on a second phone costs nothing.

The card in the app shows the tokens each summary actually used.

## If it times out or is killed

The Worker awaits the model and writes a line of NDJSON every second while it
does. That design leans on two things: awaiting a `fetch` does not burn CPU
time on Workers, and a response that keeps producing bytes is not an idle
connection. Parsing the model's streamed answer *does* burn CPU, and the free
plan's CPU allowance per request is small — if a long rulebook comes back as
`Error 1102` or the Worker is killed mid-answer, that is the limit, and the
paid plan raises it. Check the current numbers at
<https://developers.cloudflare.com/workers/platform/limits/> rather than
trusting a figure written here.

## What it will and will not accept

It is a public URL once deployed, so it is deliberately narrow:

- **POST only**, and only from the origins in `ALLOWED_ORIGINS` at the top of
  `worker.js`. If you fork this, put your own origin there.
- **The prompt is here, not in the page.** The caller chooses the language and
  sends the rulebook; it cannot send instructions. Whoever finds the URL can
  spend your tokens summarising a rulebook, and nothing else.
- The rulebook is capped at 400,000 characters, and a book with almost no text
  is refused rather than summarised.

If you would rather nobody else could call it at all, put Cloudflare Access in
front of the Worker, or add a shared secret to `ALLOWED_ORIGINS`' check — a
`.workers.dev` URL is not a password.

## Changing the model

`MODEL` at the top of `worker.js`. It is `claude-opus-5-6` because the summary
is read by someone who does not know the game and cannot tell a confident
mistake from a fact, so this is the wrong place to save money. `effort` is
`high` for the same reason. `claude-sonnet-5-6` is the cheaper option if you
want it.

## How it answers

NDJSON, one object per line: `{"t":"tick","s":12}` once a second while it
waits, then one final `{"t":"done","body":"…"}` or `{"t":"error",…}`. The ticks
exist because a rulebook at high effort can take well over a minute, and a
minute of silence is how a phone connection dies.

`body` is the JSON the app stores:

```json
{ "ok": true, "model": "…", "lang": "cs",
  "usage": { "in": 9123, "cached": 0, "out": 1840 },
  "teach": { "game": "…", "players": "…", "goal": {"text":"…","page":3},
             "setup": [...], "flow": {...}, "turn": [...], "end": {...},
             "watch": [...], "jargon": [...], "missing": [...] } }
```

A cache hit answers in exactly the same NDJSON, so the app has one format to
read and not two.

Every claim carries the page it was read on. That is not decoration: the app
checks each page against its own reading of the book before it shows the card,
and labels any reference it cannot back. See invariant 2 in `CLAUDE.md`.

## What has actually been tested

The Worker has been built with wrangler, run in workerd, and driven by the
real app: the origin allowlist, the refusal when no key is set, the refusal of
a near-empty book, the NDJSON stream, a cache miss and the hit after it, and a
rejected key coming back as a readable message. Every one of those passed.

What has **not** been exercised is the call to Anthropic itself, because that
needs a key. The request the SDK builds was captured and checked field by
field — model, effort, schema, streaming, the beta header — but the first real
answer will be yours.
