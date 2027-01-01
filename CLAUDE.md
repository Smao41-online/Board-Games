# Story teller — project context

A phone app (iPhone SE and newer) that reads a board game card out loud in
Czech: camera → text recognition → translation → speech. Lives on branch
**`Story_Teller`** — develop, commit and push there. Nothing on this branch
belongs to the galaxy database; that is `claude/board-game-database-solar-9avghh`,
and the Galaxy App is `Galaxy_App`. Do not re-add galaxy files here.

## Files

| File | Role |
|---|---|
| `storyteller/index.html` | **the whole app** — four screens, three voice engines, the Czech/English segmenter, OCR, translation, history. Everything is inline. |
| `storyteller/piper-worker.js` | the offline voices: espeak-ng (wasm) → phoneme ids → VITS model (onnx) → samples. Off the main thread because inference takes seconds. Holds **two** Czech models, one in memory at a time. |
| `storyteller/sw.js` | offline shell; caches the recognition engine and the voice machinery from jsdelivr, never a translation. |
| `storyteller/worker/worker.js` | Cloudflare Worker holding the Azure key. Deployed with wrangler, **not** served from the site. |
| `storyteller/VOICES.md` | how to set up each voice engine. |

## The three voice engines, in the order the app tries them

1. **A neural cloud voice** (`cloudReady()` = `azureReady() || elevenReady()`),
   one of two, never both:
   - **Azure** (`azureReady()`) — Vlasta ♀ / Antonín ♂, via the relay, which
     holds the key. Needs a Microsoft account; the user's sign-up was refused
     twice (`AADSTS90123`, then "account does not exist in tenant"), so treat
     this as written-and-tested but not theirs.
   - **ElevenLabs** (`elevenReady()`) — whichever two of the account's voices
     the reader picked, named on the badge by `cloudName(sex)`. Called
     **straight from the phone**, no relay; the key is in that phone only.
     This is the route the user actually has.
2. **Piper** (`piperReady()`) — Jirka ♂ and Kasandra ♀, neural, **in the
   phone**, no account, no signal. ~63 MB each, **downloaded separately**
   (`piperFor(sex)` says which one will speak and whether it is a shift).
   With one only, the other sex is that voice resampled and labelled
   `zvýšený tón` / `snížený tón`; with both, no qualifier.
3. **The phone's own voice** — Zuzana, compact, the one the user disliked.
   Always there, always the last resort.

`play(text, who, hostId)` is the single way in and falls through the list; the
badge names whoever actually spoke, including after a mid-story failure.

**English runs go to the phone's English voice in every case**, including
inside an Azure or Piper clause — `langRuns(clause)` cuts the clause and the
engine loops over the runs, so the loop is *inside* the clause and the
highlight stays per-clause.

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
11. **A Piper voice's `length_scale` default says nothing about how fast it is
    next to another voice** — it normalises that voice to its own tempo.
    Measured on the same four lines at their own defaults: **Jirka 11.1
    characters/s, Kasandra 15.3**, though his default is 1.0 and hers 1.2. So
    the page sends `lengthMul` / `noiseWMul` *multipliers* and the worker
    applies them to whichever model is speaking; absolute scales tuned against
    one voice make the other drag or gabble. Re-measure before re-tuning
    (`t3-pace`-style: synthesise the same lines, divide characters by seconds).
12. **One ONNX session in memory at a time.** Two 63 MB models is ~130 MB of
    live tensors and an iPhone SE will not have it; `ensure(id)` releases the
    old session first. A story never changes voice part-way, so the swap costs
    a few seconds only when the reader's sex changes.
13. **The worker must serialise its jobs** (a promise chain, `serial()`). The
    page prefetches a clause ahead, so without it a synth for one voice can
    race a session swap for the other.
14. **`stopSpeech()` stops the source, which kills its `onended`** — so the
    resolver of the `playBuffer` the reader is awaiting has to be called by
    hand, or the loop sits on that promise for ever and `play().then(…)` never
    runs. This was wrong from the start and only showed up under test.
15. **Kasandra is recorded ~2 dB hotter than Jirka**; without a per-voice gain
    the story jumps in loudness when the reader changes sex.
16. **Bump the `SHELL` cache name whenever `index.html` and `piper-worker.js`
    must land together.** The shell is cache-first with a refresh behind it, so
    without a bump the first open after a deploy pairs a new page with an old
    worker — different message protocol, silent failure.
17. **espeak-ng's Czech number handling is wrong, and that — not the voice —
    is most of what "painful to listen to" meant.** Measured against
    espeak-ng 1.51: `2 pole`→"dva pole" (dvě), `2 karty`→"dva karty" (dvě),
    `1 karta`→"jeden karta" (jedna), `2. kartu`→"dva kartu" (the ordinal is
    dropped), `atd.`→"á té dé" spelled out, `č.`→"če" **and a sentence break
    in the middle of the line**. Seven lines in ten. `czechSay()` fixes the
    text on the way to every engine; the text on screen is left alone.
    Only **one and two** take a gender in Czech, so the whole problem is the
    gender of the following noun — looked up in `CZ_GENDER`, and a word that
    is not there keeps its digit, because a wrong guess is worse than espeak.
    Verify changes by running the output back through `espeak-ng -v cs -q -x`.
18. **`clauses()` must not split on an abbreviation's or an ordinal's full
    stop** — `Hráč č. 2 začíná.` was being cut into two clauses with a pause
    between "č." and the number it belongs to.
19. **Do not resample a voice that already matches the asked-for sex.**
    Playing a clip at 0.96 or 1.07 shifts every formant, and that is the tinny
    colour that makes a synthetic voice obvious. `shift` is 1 for a native
    voice; only a cross-sex substitution resamples. Character comes from pace
    and silence (invariant 1), not pitch.
20. **Stay near each model's own `length_scale`** — `LEN_MIN`/`LEN_MAX` cap it
    at 0.80–1.35×. The first tuning stretched Kasandra to 1.49× to match
    Jirka's pace; a VITS voice slurs as it is pulled from what it trained on.
    Let the two readers differ in pace instead.
21. **The reverb was a tin can.** 1.1 s of raw white noise at 22 % wet over a
    voice reads as "underwater". It is 0.45 s, steeply decayed, low-passed,
    and no character uses more than 9 %.
22. **English detection needs two independent signals, never capitalisation
    alone** — Czech proper nouns are capitalised too. And the obvious letter
    rules are not all safe: `ck` is everywhere in Czech (`-cký`), so it only
    counts at the end of a word; `sh` is a real cluster (`shoda`) and `x`
    lives in loanwords (`text`), so both are weak. `th` and `oo` really are
    absent. A false positive is worse than a miss.
23. **A key only needs a relay when the page is the thing holding it.** Azure's
    does, because the relay's address is public and the key is all that guards
    it. ElevenLabs' does not: their API sends `access-control-allow-origin: *`,
    so the app calls it straight from the phone, and the key sits in that
    phone's storage and never enters the shared page. Going direct is also
    *safer* there — see 24.
24. **Do not put a free tier behind a Cloudflare Worker.** ElevenLabs disables
    free-tier usage on addresses shared with other accounts (their own help
    page names VPNs, offices and carrier pools, and says a flagged account
    cannot be recovered). A Worker is data-centre space shared with everyone.
    The Edge "Read aloud" route was rejected for the same reason — its
    troubleshooting blames data-centre and proxy addresses for the silent
    "no audio" failure. A relay changes *which* address the provider sees, and
    that is a design decision, not an implementation detail.
25. **`language_code` must not be sent to `eleven_multilingual_v2`** — the API
    reference says it "is not supported for multilingual_v2 models" and the
    request is a 400. The model takes the language from the text.
26. **`previous_text` is worth sending.** The app synthesises a clause at a
    time and concatenates, which is exactly what that parameter is for; without
    it every clause restarts flat. Inside a clause it is the run before,
    otherwise the clause before.
27. **Only one neural route is active at a time.** `azureReady()` and
    `elevenReady()` are separate, and turning either on clears the other's
    fields, because `cloudClip()` dispatches on which is set and a badge that
    names the wrong voice is worse than no badge. The audio cache key carries
    the provider and voice id for the same reason.
28. **The ElevenLabs token scheme is not the Edge one.** edge-tts's
    `Sec-MS-GEC` is a deliberate client check; its "modified SHA-256" is
    verifiably just `SHA-256("Copyright (C) Microsoft Corporation. All rights
    reserved." + data)`, but the 16-hex half is a genuine custom digest. That
    route was investigated and **not** built: it is circumvention, it is
    GPL-3.0, and it cannot be tested from this sandbox.
29. **The cloud path can hang where Piper cannot, because it decodes an MP3**
    and Piper builds its buffer from raw samples. That is exactly why Jirka
    worked on a phone where Vlasta silently never arrived, and it cost an
    evening to find because every other suspect — relay, key, region, origin,
    service worker — was innocent. `decodeAudioData` fails two silent ways on
    Safari: older iOS has only the callback form and returns `undefined` from
    the promise-style call, so the caller plays nothing; and a **suspended
    context defers decoding without ever settling**. `decodeAudio()` wires up
    both the callbacks and the promise, takes whichever answers first, and
    keeps a timer under it. `playBuffer` resolves from a guard timer as well
    as `onended`, for the same reason from the other side (see 14), and
    `cloudClip`'s abort timer covers **reading the body**, not just the
    headers — clearing it when `fetch` resolves leaves `arrayBuffer()`
    unbounded. **Every await the reader sits on needs a floor under it**: a
    spinner with no limit is a bug even when the request itself is fine.
30. **Make a failing step name itself.** The voice test now reports which
    stage it reached — `spojení s relay`, `dekódování zvuku (24 kB přišlo)`,
    `přehrání (4.1 s, zvuk suspended)`. That one change turned an
    undiagnosable spinner into a one-tap answer, and it is what separated "the
    relay is broken" from "this phone will not decode". Do the same for any
    multi-stage thing the user has to wait on.

## The user's own setup — Azure is live and working

- **Vlasta and Antonín read on the user's phone.** The relay is deployed at
  `https://storyteller-voice.rulecoach.workers.dev`, Speech resource on **F0**
  in **centralus**, and both voices were confirmed working end to end. The
  earlier refusals (`AADSTS90123`, then `AADSTS50020` "account does not exist
  in tenant") were fixed by going through **Try Azure for free**, which is what
  mints a tenant; a personal Microsoft account signed into the portal has none,
  and Microsoft documents that as expected.
- **Diagnosing the relay from here needs the Worker's host allowed**
  (`storyteller-voice.rulecoach.workers.dev`, already on the environment). A
  `GET` returns its banner and a `POST` with `Origin:
  https://smao41-online.github.io` returns real MP3 — that one call settles
  whether a voice problem is Azure's end or the phone's, and it is the first
  thing to try next time.
- **The trial clock is 30 days, not 12 months.** `F0` is a *pricing tier*, not a
  promotional allowance, so it costs nothing and never touches the $200 — but
  Microsoft disables *the whole subscription* when the credit expires at day 30
  unless the user presses **Upgrade subscription**. Upgrading charges nothing
  while only F0 is in use. If the app goes quiet a month after setup, this is
  why, and it is not a bug in the relay.
- **The user already has Cloudflare and Node**, via the `Rules_coach` branch —
  `rules/worker/` deploys `rules-coach-teach` with the same
  `npx wrangler secret put` / `npx wrangler deploy` pattern and the same
  `compatibility_date`. So the Story teller relay is a *second* Worker on an
  account that already works, not a new toolchain. Do not treat the wrangler
  deploy as a barrier for them, and consider that branch's worker the reference
  for how they like these written.
- **ElevenLabs stays configured as the fallback** and needs no Cloudflare at
  all. The user will choose between the two once Azure has run for a while.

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
  `us.aws.cdn.hf.co` allowed to test the voice for real. Both models download
  in under ten seconds there; **do download them and synthesise for real**.
- Use `chromium.launchPersistentContext` with a fixed profile directory so the
  126 MB of models is paid for once across test runs.
- **The service worker will serve the page you just edited from its cache.**
  Reload until a constant you changed is the one running, or the test is
  measuring the previous version — this quietly invalidated a whole round of
  tuning numbers once.
- `speechSynthesis` alone is not enough to stub: Chromium refuses a plain
  object for `utterance.voice`, so `SpeechSynthesisUtterance` needs a stub too
  (`Object.defineProperty` again).
- The segmenter and `czechSay()` are pure and testable in node: slice from the
  `A full stop that ends an abbreviation` comment to the `speaking` banner out
  of the extracted script and `require` it.
- `apt-get install espeak-ng` gives the same g2p the app uses, so
  `espeak-ng -v cs -q -x "<text>"` shows what a Czech line will actually be
  pronounced as. This is the only way to check a normalisation change without
  a Czech ear — do it before and after.
