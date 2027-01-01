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
npx wrangler secret put ANTHROPIC_API_KEY     # paste the key; it is never written to disk here
npx wrangler deploy
```

`wrangler deploy` prints a URL ending in `.workers.dev`. Open the app, go to
**O aplikaci / About**, paste it into **Relay pro shrnutí**, and press Uložit.
That address is all the phone stores — no key, no account.

To check it is alive, open the URL in a browser: it answers with one line of
text saying what it is.

## What it costs

One summary is one reading of the rulebook. A 20-page rulebook is roughly
10,000 tokens in and 2,000 out, which on Claude Opus 5.6 is a few cents. The
app writes a summary only when you tap the button, keeps it in the phone
afterwards, and the Worker caches the answer by content for a month — so the
same rulebook on a second phone costs nothing.

The card in the app shows the tokens each summary actually used.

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

Every claim carries the page it was read on. That is not decoration: the app
checks each page against its own reading of the book before it shows the card,
and labels any reference it cannot back. See invariant 2 in `CLAUDE.md`.
