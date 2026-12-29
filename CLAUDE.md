# Story teller — project context

A phone app (iPhone SE and newer) that reads a board game card out loud in
Czech: camera → text recognition → translation → speech. Lives on branch
**`Story_Teller`** — develop, commit and push there. Nothing on this branch
belongs to the galaxy database; that is `claude/board-game-database-solar-9avghh`,
and the Galaxy App is `Galaxy_App`. Do not re-add galaxy files here.

## Files

| File | Role |
|---|---|
| `storyteller/index.html` | **the whole app** — four screens, three voice engines, OCR, translation, history. Everything is inline. |
| `storyteller/piper-worker.js` | the offline voice: espeak-ng (wasm) → phoneme ids → VITS model (onnx) → samples. Off the main thread because inference takes seconds. |
| `storyteller/sw.js` | offline shell; caches the recognition engine and the voice machinery from jsdelivr, never a translation. |
| `storyteller/worker/worker.js` | Cloudflare Worker holding the Azure key. Deployed with wrangler, **not** served from the site. |
| `storyteller/VOICES.md` | how to set up each voice engine. |

## The three voice engines, in the order the app tries them

1. **Azure** (`cloudReady()`) — Vlasta ♀ / Antonín ♂, real neural Czech, via the
   relay. Needs a Microsoft account; the user's sign-up is refused
   (`AADSTS90123`), so this is configured-but-unused for them.
2. **Piper** (`piperReady()`) — Jirka, neural, **in the phone**, no account, no
   signal. ~90 MB once. The only Czech Piper voice, and male: ♀ is him
   resampled up, labelled `zvýšený tón`.
3. **The phone's own voice** — Zuzana, compact, the one the user disliked.
   Always there, always the last resort.

`play(text, who, hostId)` is the single way in and falls through the list; the
badge names whoever actually spoke, including after a mid-story failure.

## Hard-won invariants

1. **A character is timing, not just pitch.** The text is cut into clauses and
   the app chooses the silence between them (560 ms dramatic, 120 ms funny).
   That is also what stops Safari stalling on a long utterance.
2. **iOS grants audio only inside a tap**, and only if the AudioContext is
   created and resumed there — not after an `await`. Every button that can lead
   to speech calls `unlockAudio()` first.
3. **`navigator.audioSession.type='playback'`** where iOS offers it, or the
   ring/silent switch swallows the story.
4. **Pitch without stretching** = synthesise slower by factor *f*
   (`length_scale`) and play at rate *f*. Both knobs or neither.
5. **int64 tensors need real BigInts.** `BigInt64Array.from([n])` throws on a
   Number; it must be `BigInt(n)`.
6. **Wasm threads need cross-origin isolation**, which GitHub Pages cannot
   send. ORT runs single-threaded; do not "optimise" that back.
7. **A prefetched clause that is never reached must have a `.catch`** attached
   or it surfaces as an unhandled rejection. Awaiting it still throws.
8. **Translation is never cached by the service worker** — the text is the
   user's and a stale answer is worse than none. The app keeps its own copies.
9. **Only the issue text is read, never attachments** — same rule as the galaxy.
10. The user opens the app from the live URL, not a file, because the camera
    needs https.

## Deploy

`pages-story.yml` copies `storyteller/` into `gh-pages` on every push here.
**The galaxy's `pages.yml` wipes `gh-pages`** (`checkout --orphan` + force
push), so what puts the app back afterwards is `pages-restore.yml` — and that
one lives on the **default branch**, because `schedule` and `workflow_run`
triggers are only ever read from there. A copy of it on this branch would be
dead text. The same trap already cost the project once: `pages-app.yml`
carried a cron for six months that never fired.

## Testing

- Syntax: extract `<script>…</script>` into a .js file and `node --check` it.
  Do the same for `sw.js` and `piper-worker.js`.
- Playwright: `executablePath:'/opt/pw-browsers/chromium'`,
  `devices['iPhone SE']`, `--autoplay-policy=no-user-gesture-required`.
  Stub speech with `Object.defineProperty(window,'speechSynthesis',…)` — a
  plain assignment silently fails. Watch what reaches the speakers by wrapping
  `AudioContext.createBufferSource`.
- `ctx.route()` disables Chromium's HTTP cache, so never measure bandwidth
  while intercepting.
- The sandbox needs `cdn.jsdelivr.net`, `huggingface.co` and
  `us.aws.cdn.hf.co` allowed to test the voice for real.
