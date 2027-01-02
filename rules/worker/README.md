# The teaching relay

The app writes its own summary of a rulebook — setup, how a turn goes, what
beginners get wrong — and that is the one thing in it that needs a model. A
model needs a key, and **the key can never be in the app**: the page is public
and anyone can read it.

So the key lives here, in a Cloudflare Worker, exactly as the Story teller
app's speech key lives in `storyteller/worker/worker.js`. The phone sends the
rulebook text it already has, the Worker asks the model, and the key never
leaves Cloudflare.

**Which model provider is a setting.** `PROVIDER` in `wrangler.toml` is
`gemini` (Google AI Studio) or `anthropic` (Claude). Gemini is the default
because signing up needs a Google account and nothing else — no identity
check, no card. Adding a third provider is one object in `providers.js`.

This folder is **not published**. The deploy workflow deletes it from the copy
it puts on the site, along with every PDF.

## Deploying it

You need a Cloudflare account (the free plan is enough) and an API key.

For the default provider, get the key at <https://aistudio.google.com/apikey>
— sign in with a Google account, press **Create API key**. There is a free
tier and no payment method is required for it.

```bash
cd rules/worker
npm install                                 # only wrangler; the relay itself has no dependencies
npx wrangler login                          # opens a browser; once per machine
npx wrangler secret put GEMINI_API_KEY      # paste the key; it is never written to disk here
npm run deploy
```

For Claude instead, set `PROVIDER = "anthropic"` in `wrangler.toml` and put
`ANTHROPIC_API_KEY` in place of `GEMINI_API_KEY`. That account does ask for
identity verification, which is why it is not the default.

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
npx wrangler dev --var BASE_URL:http://127.0.0.1:8799 --var GEMINI_API_KEY:anything
```

`BASE_URL` is an ordinary variable, not a secret. Its real use is a
**Cloudflare AI Gateway** in front of the provider, which gets you request
logs, caching and a spend cap; the commented line in `wrangler.toml` is the
shape.

### Checking the key landed, for nothing

The key check runs before the rulebook is looked at, so a deliberately empty
request says which without ever reaching the model:

```bash
curl -s -X POST -H 'Origin: https://smao41-online.github.io' \
  -H 'Content-Type: application/json' \
  --data '{"lang":"cs","pages":[{"n":1,"text":"x"}]}' \
  https://rules-coach-teach.<your-subdomain>.workers.dev
```

`{"error":"too-little-text"}` means the key is there and the relay is ready.
`{"error":"not-configured"}` means it is not — run `npx wrangler secret put
GEMINI_API_KEY` and deploy again. Neither spends a token. `wrangler deploy`
also lists a `Secret` binding next to `env.PROVIDER` once a key is set; if the
bindings list shows only `PROVIDER`, there is no key.

### Checking the request shape, for almost nothing

The check above stops before the model, so it proves the key and nothing
else. To validate the whole request body against the real API, send the
smallest book that gets past the 400-character floor — a few hundred tokens
in, a short summary out:

```bash
curl -s -X POST -H 'Origin: https://smao41-online.github.io' \
  -H 'Content-Type: application/json' \
  --data "$(node -e "const t='Hrac vede karavanu pres poust a prodava sul ve mestech. '.repeat(10);console.log(JSON.stringify({lang:'cs',title:'Test',pages:[{n:1,text:t}]}))")" \
  https://rules-coach-teach.<your-subdomain>.workers.dev
```

A `{"t":"done",...}` line means the shape is right and the relay works end to
end. A `{"t":"error","code":"request",...}` line carries the provider's own
complaint about whichever field it dislikes — that is the cheapest way to find
a wire-format mistake, and worth running once after any change to the request
body in `providers.js`. No stub can catch those: a stub is written from the
same reading of the API that the bug came from.

The same, for a question rather than a summary — this is the one to run
after changing anything in the ask path, because `mode` decides a different
prompt and a different schema and neither is exercised by the check above:

```bash
curl -s -X POST -H 'Origin: https://smao41-online.github.io' \
  -H 'Content-Type: application/json' \
  --data "$(node -e "const t='Hrac vede karavanu pres poust a prodava sul ve mestech. '.repeat(10);console.log(JSON.stringify({lang:'cs',title:'Test',mode:'ask',question:'Co dela hrac ve svem tahu?',pages:[{n:1,text:t}]}))")" \
  https://rules-coach-teach.<your-subdomain>.workers.dev
```

The `done` line should carry an `ask` object with `covered`, `short`,
`answer` and `missing` — not a `teach` object. A `teach` object means the
deployed Worker predates the ask mode and ignored `mode`, which also means it
just wrote a whole summary for nothing.

### Why there are no SDKs

Both providers are plain `fetch`. The official SDKs were tried first and were
a mistake here: 2.5 MB of JavaScript, parsed on every cold start, to send one
request and read one stream. A Worker gets a small budget of CPU time to
evaluate its own code before it is allowed to serve anything, and two bundled
SDKs is how you spend all of it on nothing. Written with `fetch` the whole
relay uploads as 16 KiB.

(For the record, the first deploy failed for an unrelated reason — an
unverified email on the Cloudflare account — and the size was a wrong guess at
the cause, made from a truncated error message. The rewrite stands on its own
merits; it was not the fix for that.)

### If the model name is wrong

Model names move. If a summary fails with *this key cannot use that model*,
ask your key what it can see and put the answer in `MODEL`:

```bash
curl -s -H "x-goog-api-key: $GEMINI_API_KEY" \
     https://generativelanguage.googleapis.com/v1/models | grep '"name"'
```

## What it costs

One summary is one reading of the rulebook: roughly 10,000 tokens in and
2,000 out for a 20-page book. On Google's free tier that is free, within its
daily limits; on a paid tier it is a few cents. The app writes a summary only
when you tap the button, keeps it in the phone afterwards, and the Worker
caches the answer by content for a month — so the same rulebook on a second
phone costs nothing.

**One thing to check for yourself before you send a publisher's rulebook.**
Providers differ on whether free-tier traffic may be used to improve their
models, and that is a question about someone else's copyrighted document, not
just about you. The Worker sends Gemini `store: false`, so nothing is kept
server-side as conversation history, but that is not the same promise as "not
used for training". Read the terms of whichever tier you are on. If the answer
matters to you, a paid tier usually carries the stronger undertaking.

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

`MODEL` in `wrangler.toml`; leave it out for the provider's default. Both
providers are asked to think hard — Gemini at `thinking_level: HIGH`, Claude
at `effort: high` — because the summary is read by someone who does not know
the game and cannot tell a confident mistake from a fact. This is the wrong
place to save money.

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
real app, on **both** providers: the origin allowlist, the refusal when no key
is set, the refusal of a near-empty book, the NDJSON stream, a cache miss and
the hit after it, and 401 / 429 / 404 / 503 each arriving as its own readable
message. Every one of those passed.

What has **not** been exercised is the call to Google or Anthropic itself,
because that needs a key. The request each SDK builds was captured and checked
field by field — endpoint, model, thinking level, schema, streaming,
`store: false`, the key header — but the first real answer will be yours.
