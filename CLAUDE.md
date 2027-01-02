# Rules coach — project context

An iPhone app that shows a game's rulebook PDF as the publisher
set it, searches every rulebook at once and marks the hit on the page, answers
players' questions in Czech or English, falls back to BoardGameGeek when the
rulebook does not cover the question, and teaches a game through a summary and
answers a typed question from the rulebook. **The phone is an iPhone 16 on a current iOS**; the SE 1st
generation was the target until its owner moved on, and the floor the code now
assumes is iOS 16.4. Lives on branch **`Rules_coach`** — develop, commit and
push there. This is an orphan branch: it shares no history with the galaxy or the
other apps, and nothing from them belongs here.

**Read `README.md` first.** The keyless half is built and working: load a PDF,
read the real page, search every rulebook, jump to a section, translate a
paragraph, hand the question to BGG, in Czech or English. The **teaching**
half is built too and is the one part that needs a model: **Naučit / Teach me**
writes the setup and the play out of the rulebook for a beginner, on a tap,
with every claim carrying the page it came from. **Answering a typed question** is built too: ask in the search
box, scoped to one game, and the answer comes back in the app's own words with
every part citing its page — or it says the rulebook does not cover it and
hands the question to BGG. The key lives in a Cloudflare Worker
(`rules/worker/`), never in the page, and **which provider runs it is a
setting** — Google AI Studio by default.

## The sibling apps, for context

| Branch | App |
|---|---|
| `Story_Teller` | scans a card and reads it aloud in Czech. Its `worker/` is the pattern to copy for the relay, and its `sw.js` for offline caching. |
| `Galaxy_App` | the collection on the phone |
| `claude/board-game-database-solar-9avghh` | the database, the data files, the workflows |

## Files

| File | Role |
|---|---|
| `rules/index.html` | **the whole app** — library, search, the drawn page and its tap/highlight overlay, the text view, translation, both languages. Everything inline. |
| `rules/pdftext.js` | PDF.js text items → gutters, columns, lines in reading order, paragraphs; plus the word index, the language guess, the section headings and `audit()`, the import check. Takes the plain objects `getTextContent()` returns and nothing else, so it runs in node (`module.exports`) and is tested there. |
| `rules/vendor/` | PDF.js 3.11.174 legacy, vendored: `pdf.min.js`, `pdf.worker.min.js`, `standard_fonts/`. Do not upgrade without reading invariant 6. |
| `rules/worker/` | **the only thing that needs a key**: a Cloudflare Worker holding the model key and the teaching prompt, copied from `storyteller/worker/`. `teach.js` holds both prompts and both schemas, provider-neutral; `providers.js` is Gemini and Claude; `worker.js` is CORS, caps, cache, the mode and the stream. Not published — the deploy workflow deletes it. `README.md` there is the deploy. |
| `rules/sw.js` | offline shell, PDF.js included. Never caches a translation. The standard fonts are cached on demand, not on install. |

## Decided, and why

- **PDF.js draws the page; it is not a text extractor we happen to use.** The
  user's complaint was that a rulebook read as "plain text with no content" and
  that Czech letters were missing. Both came from the hand-written reader
  (`rules/pdf.js`, now deleted), which knew WinAnsi and `/ToUnicode` and had no
  notion of columns. The page on screen is now a canvas rendered from the PDF,
  and the search, the highlight and the tap-to-translate are an overlay on top
  of it. There is **one** reading path; the old reader is gone, not kept as a
  fallback.
- **Keep the PDF *and* the text.** Rendering needs the bytes, so the PDF goes
  into IndexedDB beside the pages of text. A book costs its PDF (2–8 MB) plus
  its text (50–300 kB). **Drop the PDF** — per book, or all of them under
  Storage — keeps everything but the drawn page. A write that exceeds the quota
  falls back to storing the text alone and says so.
- **The store is `rc.books.v2`.** `v1`'s records hold text from the broken
  reader with no PDF beside them, so there is nothing to migrate. The app
  detects the old store, explains in one card, and offers to delete it.
- **Storage is still the iOS Files picker** (so iCloud Drive works) — no
  account, no API key, no sign-in. The cost: the app cannot *list* an iCloud
  folder, Apple publishes no API for it, so each rulebook is picked by hand
  once. Google Drive was the alternative and was turned down.
- **One model call, on a tap, and the key is in a Worker.** Everything that
  works without a key was built first and still works without one; the
  teaching summary is the single exception. It runs only when the button is
  pressed — never on import, never on open — because it costs real money and
  because the user asked for it that way. The key is held by the Worker,
  exactly as `storyteller/worker/worker.js` holds the Azure key; the phone
  stores only the Worker's address, in `localStorage` as `rc.relay`. The prompt lives in the Worker, not in the page, so whoever finds
  the URL can spend tokens summarising a rulebook and nothing else. The answer
  is written once and kept on the book's record, so it is offline afterwards
  and a second tap is a deliberate rewrite.
- **The provider is a setting, and the default is Google.** This was built on
  Anthropic first and then moved, because creating an Anthropic Console
  account needs an identity check and the owner of this phone refused — an
  entirely reasonable position, and the reason `providers.js` exists at all
  instead of the call sitting inline. Google AI Studio is the default: a
  Google account, a free tier, no card. Claude is kept and still works under
  `PROVIDER = "anthropic"`. **Do not make a provider's API shape leak past
  `providers.js`** — `teach.js` holds the prompt and one plain JSON Schema,
  and `strict()` adds the `additionalProperties: false` that Anthropic wants
  and Gemini does not. A third provider is one more object and nothing else.
  Gemini is sent `store: false`: the rulebook is a publisher's document and
  leaving it in someone's conversation history is not ours to do.
- **The relay calls `fetch`, not an SDK.** Both SDKs were tried and both came
  out: 2.5 MB of JavaScript parsed on every cold start to send one request and
  read one stream. A Worker gets a small CPU budget to evaluate its own code
  before it may serve anything, and two bundled SDKs spends all of it on
  nothing. (This was blamed for the first deploy failing. It was not the
  cause — that was an unverified email on the Cloudflare account, diagnosed
  wrongly from a truncated error. The rewrite earns its place anyway; do not
  repeat the inference.) `storyteller/worker/worker.js`
  calls Azure with `fetch` and was the pattern to copy from the start. The
  relay is now 16 KiB and `npm install` fetches only wrangler. The cost is
  ours: `events()` reassembles the SSE by hand, so it is tested against a stub
  that splits every frame mid-line and mid-character.
- **An SDK constant's name is not the value it sends.** Dropping the SDKs
  meant writing the wire format out by hand, and `ThinkingLevel.HIGH` was
  copied across as the string `'HIGH'` when what the enum actually puts on the
  wire is `'high'`. The real API rejected it; no stub could have, because the
  stub was written from the same wrong reading. When a literal is transcribed
  out of a library, it is the **value** that has to be read, not the
  identifier — and a field only a live call can check is worth naming as such
  in a comment.
- **Where a name had to be guessed once, read them all and keep the raw.**
  The live API reported every token count as zero: the SDK's types said
  `usage.input_tokens` and the wire evidently says something else. Guessing a
  second set of names is how `'HIGH'` happened, so `countTokens()` accepts
  every name the family plausibly uses and carries the object through as
  `usage.raw`. The next real answer then says what the shape is, for nothing
  and with no diagnostic to run. Drop `raw` once the names are known.
- **Read the status; never ask an error what class it is.** Both SDKs threw a
  per-condition subclass (`AuthenticationError`, `RateLimitError`) rather than
  the base class their own docs name, so `instanceof ApiError` was false for
  every failure and the phone got a bare "relay" for a used-up free allowance.
  The SDKs are gone now and `classify()` reads the number off a `fetch`
  response instead, which is the same lesson from the other side.
- **A page cannot change the phone's settings; it can ask to hold the screen.**
  The owner's report was that the summary stops if the phone is not kept
  awake, and the ask was to change iOS's Auto-Lock for the duration and put it
  back. There is no such API and there never has been — so nothing is changed
  and nothing needs restoring. What exists is the Screen Wake Lock API
  (Safari 16.4, which is the floor), and `takeWake()` asks for it **inside the
  tap**, before any `await`, or iOS does not grant it (invariant 3). iOS drops
  the lock whenever the page is hidden, so it is taken again on
  `visibilitychange`, and released the moment the work ends or fails.
  The lock is not enough on its own, because it can be refused and because
  locking the phone by hand still suspends the page. From the page, a
  suspended request does not look like an error: **the stream just ends, with
  no `done` and no `error`**. So a stream that ends saying nothing is retried
  once, and only that case — a refused key says the same thing twice. The
  retry is normally free and instant: the relay keeps each answer by content
  for a month, so the second request is answered from its cache rather than by
  the model. `teachCut` is what the owner sees if it happens twice.
- **Two modes, one relay, and the provider knows about neither.** The summary
  and a single answer are the same call with a different prompt and a
  different schema, so `mode` is a field on the request and the Worker picks
  `system`/`block`/`tail`/`schema` from it. A provider is handed exactly those
  four things and is told nothing about what is being asked — that is what
  keeps `providers.js` to one object per company. A third mode is three lines
  in `worker.js`.
  **What is asked comes after the rulebook, never before it.** The book is then
  a stable prefix a provider can cache, so the second question about a game
  re-reads none of it — on Anthropic that is `cache_control` on the book block
  explicitly, and the cache key includes the question so two questions are two
  entries and the same question twice is one.
- **An answer is a refusal when the book is silent, not a thinner answer.**
  This is the whole reason the feature needed writing rather than being a
  search box with a model behind it. `covered` is `yes`/`partly`/`no`, and on
  `no` the card shows no answer list at all — it says the rulebook does not
  cover it and offers BGG, which is where a question a rulebook does not
  settle has always gone. The prompt says so at length and the suite asserts
  it: a question about something no rulebook prints must come back with an
  empty answer and a BGG button, because a thin answer with a citation stapled
  to it is the failure mode that matters at a table.
  **An example is the one part that is knowingly not in the book, and it is
  labelled, not checked.** The owner asked for a worked example in the answer,
  which is a different kind of thing from everything else on the card: a made-up
  situation at the table with real numbers, to show the rule working. It cannot
  be run through `teachChecker()` — its words were never printed, so an honest
  example would be flagged every time — so it is not, and it carries a plain
  page chip to the rule it illustrates, with a line saying it is an
  illustration and not text from the rulebook. It is kept honest from the other
  end instead: the prompt may use only rules already stated in the answer, must
  take every number from the book, and must return `null` rather than invent the
  rule that working the example would need. The card drops it outright on
  `covered: no`, for the same reason it drops the answer — an example is an
  invented rule in softer clothing — and the suite plants one there to prove it.
  **The card enforces it rather than trusting the prompt to.** `askCard()`
  drops the answer list outright when `covered` is `no`, whatever came back, so
  a model that refuses and then answers anyway cannot get the answer onto the
  screen — and the suite's mock does exactly that, on purpose. Invariant 2 is
  not a thing to leave resting on a model following instructions.
  Searching stays first, free and keyless: it shows the page and the reader
  decides. Asking costs a tap and says so before it is tapped.
  **A feature nobody can find is not shipped.** The bar was first built only
  by typing or by changing scope, and rendered nothing at all below three
  characters — so opening the search view showed no sign the feature existed,
  and the owner reported exactly that. `showView('vFind')` and `paintLang()`
  now build it too, and with an empty box it carries one dim line saying an
  answer is possible. Offer nothing that cannot be pressed, but never leave a
  state in which the feature is invisible.
- **The summary cites, and the citation is checked.** Invariant 2 says cite or
  disclaim, and a page number nobody verifies is not a citation. The Worker's
  schema makes `page` required on every claim; `teachChecker()` in the app then
  asks its own reading of the book whether that page really carries those
  words, and labels what it cannot back. Be exact about what that proves: it
  proves the words are on the page, **not** that the rule is — the UI says so
  in those terms and must keep saying so. Where the summary is in the other
  language from the rulebook only figures and names survive, so the check falls
  back to those and reports "unchecked" rather than flagging a translation it
  cannot read.
- **The PDF is never modified, and there is no correction pass.** Everything
  the reader knows about a publisher's typesetting — the trimmed page, lines
  decided whole rather than run by run, the measured column, healed hyphens —
  is how a page is *read*, in `pdftext.js`, on every page of every import and
  again at render time. There is one reading path and no repaired copy of the
  file. Do not be tempted to "normalise" a rulebook into a second PDF: the page
  on screen is the publisher's own bytes, that is the whole point of invariant
  1 and of drawing the page at all, and a rewritten file would have to be kept,
  stored and kept in step.
  **PDF.js itself is untouched** — the vendored bundle has not been edited
  since the day it was added and must not be, or an upgrade silently drops the
  patch (invariant 6). Every fix lives in our own code on top of it.
  What the user *can* reasonably want from "check it first" is to be told how
  the reading went, which is `PDFText.audit()`: it looks at the result and
  reports pages with no text layer, pages where almost every line came out as
  its own paragraph, and pages that read as four or more columns, plus the
  counts worth seeing. **It reports and never blocks** — a page of a map really
  does read as four columns of labels, and refusing the book over it would be
  worse than useless.
- **Two independent languages**, both switchable mid-game: the rulebook's
  (detected) and the interface's (chosen). Every string is in `T`.
- **Three ways to pick what gets translated, because one is not enough.** Tap a
  paragraph is the quick one and depends on the app having guessed where the
  paragraph ends. **Vybrat / Select** turns the overlay into a drag-a-window
  mode: whatever is printed inside the rectangle is translated, in reading
  order, and the app's guess does not come into it. In the text view the text
  is real, so iOS gives its own handles and a **Přeložit výběr** button appears
  over whatever is marked. All three end in `showTranslation()`.

## Hard-won invariants

1. **Never publish the rulebooks.** They are the publishers' copyrighted
   documents and this repository's site is public. Private cloud copies are
   fine; `gh-pages` is not. No PDF, and no extracted rulebook text, goes into a
   deployed folder. The deploy workflow deletes `*.pdf` from the copy it
   publishes and must keep doing so.
2. **Answer from the rulebook, with the page named, or say it is not in there.**
   A confidently invented rule is worse than "not covered — here is what BGG
   says". Cite, or disclaim.
3. **iOS grants audio and other gated APIs only inside a tap**, not after an
   `await` (Story teller invariant 2) — relevant if answers are ever read out.
4. **`schedule` and `workflow_run` are read from the default branch only.** Any
   deploy for this app triggers on `push` here; whatever has to survive the
   galaxy's gh-pages wipe belongs in `pages-restore.yml` on the default branch,
   which also needs this app's folder added to it.
5. **The camera and any cross-origin fetch need https** — the app runs from the
   live URL, never from a file.
6. **PDF.js is on the 3.x legacy build, and no longer has to be.** It was
   pinned there because 4.x uses class static blocks (Safari 16.4) and
   `Promise.withResolvers`, which iOS 15 cannot even parse — a blank app, not a
   degraded one. That constraint is gone with the SE. Upgrading is now a fair
   piece of work to do on its own, with the suite in `test/` to catch it: 4.x
   ships ES modules, so `lib()` would load `pdf.min.mjs` with a dynamic
   `import()` instead of a script tag, and the worker becomes a module worker.
   Do not fold it into a change that also alters the layout code — when a real
   rulebook then reads wrong, nobody can tell which half did it.
   The `Array.prototype.at` and `Object.hasOwn` shims at the top of the inline
   script were there for iOS 15.0–15.3, which 3.11's bundle calls but does not
   polyfill. They cost three lines and they keep the app working on an older
   phone someone hands you at the table, so they stay.
7. **Look-behind in a regex is allowed again** (Safari 16.4), but `sentences()`
   stays hand-written: it works, it is tested, and rewriting it buys nothing.
8. **Czech plurals are 1 / 2–4 / 5+** — "3 strany", not "3 stran". `nPages`,
   `nWords` and `nBooks` in `T` do it; do not interpolate a bare noun.
9. **A gutter is found by projecting only the narrow items, and it may be
   dirty.** The textbook whitespace projection — every item, strip must be
   empty all the way down — fails on a real rulebook, and failing means the two
   columns are welded together line by line: "Přehled hry Egyptský hráč
   umístí…". Two reasons, both normal typesetting: the gutter is 4 mm and not
   11, and full-width banners, headings and tables cross it. So `gutters()`
   ignores any item wider than 55% of the page (those are the things that cross
   it) and lets a gutter be occupied in up to 20% of the bands. What stops it
   inventing columns on a single-column page is not a tighter threshold but the
   share-of-text check in `columns()`: a strip between a bullet and its text
   makes one band with all the words and one with almost none, and that cut is
   dropped. Any change here must be run against `qadesh_uzka_mezera_cz.pdf`
   *and* every single-column test file.
10. **Marking a hit and clipping a snippet are two functions.** `markAll()`
   marks and never shortens — the reader uses it. `snippet()` clips to a window
   around the hit and is only for search results. Using `snippet()` in the
   reader truncates paragraphs with an ellipsis, which is how the page became
   unreadable the first time it was tried.
11. **A nested dictionary needs brace counting, a `/Length` is the only safe
    stream length, and an InDesign rulebook hides its page tree in `/ObjStm`.**
    These were the hand-written reader's scars; PDF.js handles all three. They
    are kept here because the object-stream case is still worth testing against
    — it is what every publisher PDF looks like.
12. **A band is decided for the whole printed line, never run by run.** PDF.js
    hands back runs, not lines: one line of *Armádní generál* arrives as
    "Spojené státy americké mají loďstvo ve Východním Pacifiku (", then "A)" in
    italic, then " a armádu v Západních". Judged alone the long run crosses the
    gutter and the short ones sit inside a column, so the single line is torn in
    two and reading order files the halves apart — the sentence comes back
    scrambled, which is what tapping it returns. If any run of a line crosses a
    gutter, the whole line is full-width and is put back together in print
    order.
13. **A publisher's page does not start at (0, 0), and the overlay has to be
    built from the corner it is drawn from.** `page.view` is the box PDF.js
    draws the canvas from; *Armádní generál* is set with bleed and trimmed, so
    its corner is (29.17, 29.17). `getTextContent()` goes on reporting
    positions in the **untrimmed** space, so an overlay built from them sits
    29 points up and to the right of the words — three lines' worth. A search
    hit marked the wrong line and the margin beside it; a tap landed on the
    wrong paragraph. `boxes()` subtracts the corner once, so every column, line
    and box downstream is in the coordinates of the page on screen, and both
    callers of `layout()` pass `page.view[0], page.view[1]`. Nothing a browser
    prints is ever trimmed, which is why only `qadesh_orezany_cz.pdf` — a
    generated file given a crop box by pikepdf — can catch this.
14. **A column is measured by the type printed in it, near the line, not by the
    band.** A band runs margin to margin; the type inside it does not. Measured
    against the band, every line of a justified column "stopped short" and every
    line became its own paragraph — tap one and you got a line, not the
    paragraph. And the measure is not constant down a column either: a rulebook
    runs its prose around a flag, so one paragraph starts 229 pt wide and
    finishes 286 pt. `localW` takes the longest line within three lines, in the
    same column. A line ending in a hyphen never counts as short.
15. **Line-end hyphens are healed when lines become a paragraph, and only
    then.** "odstraň- te" is not a word: it does not translate and it cannot be
    searched. `joinLines()` drops the hyphen when the next line carries on in
    lower case, and the index and the search snippets are built from paragraphs
    for the same reason. The stored lines keep the hyphen the page prints,
    because the reader draws the page as it is. The known cost: a compound
    broken at its own hyphen ("česko-/německá") loses it. Rulebooks hyphenate on
    nearly every justified paragraph and break compounds rarely, so this is the
    cheaper error.

## Testing

- `bash test/run.sh` does all of it: syntax, generates the rulebooks, serves
  the repo and runs both suites. 164 assertions.
- Syntax: extract `<script>…</script>` to a .js file and `node --check` it;
  same for `pdftext.js` and `sw.js`.
- `pdftext.js` runs in node: `require('./rules/vendor/pdf.min.js')` with
  `GlobalWorkerOptions.workerSrc` pointed at the vendored worker gives a fast
  loop for the column and paragraph logic, with no browser.
- The teaching relay is mocked with `ctx.route`, never called for real: the
  suite must stay free to run. What the mock's answer is built from matters —
  the claims that should pass are honest paraphrases of the fixture's own
  page 1, and the planted ones (a page the book has not got, a sentence whose
  words are nowhere, a sentence only the last page carries) are what
  `teachChecker()` has to catch. Assert the verdicts directly through
  `pg.evaluate(() => teachChecker())` as well as through the card: the card
  shows only that the check fired.
- **Nothing reaches the relay without a tap.** The suite counts the calls and
  asserts zero on opening the view, zero with no relay address set, exactly
  one per tap, and still one after a reload. The same for a question: zero
  while typing, zero with the whole shelf in scope, one per tap, none for a
  question already asked, and one more only for **Zeptat se znovu**. If a change makes the summary
  write itself, that is what catches it.
- Playwright: `executablePath:'/opt/pw-browsers/chromium'`,
  `devices['iPhone 16']` (override with `RC_DEVICE`). Serve with
  `python3 -m http.server 8755`, load
  `http://localhost:8755/rules/index.html`, drive the picker with
  `page.setInputFiles`. Mock the relay with `ctx.route`; never measure
  bandwidth while intercepting, because routing disables the HTTP cache.
- Test rulebooks are generated. Seven kinds, and each one catches something:
  1. **English, single column** — Playwright `page.setContent(html)` then
     `page.pdf({format:'A4'})`.
  2. **Czech, single column, heavy diacritics** (`poušti`, `přízně`, `vítěz`).
  3. **Two columns** — the reading-order case. Chromium `column-count:2` with a
     `column-span:all` title.
  3b. **Two columns the way a publisher sets them** — `column-gap:4mm`, with
     banners and a full-width table crossing the gutter. This is the one that
     matters: the 11 mm version passes with a column finder that the real
     thing defeats. See invariant 9.
  3c. **The worked-example sheet** (`qadesh_priklady_cz.pdf`) — the shape that
     defeated everything above, and what the user's own rulebook is made of.
     Type set narrower than the page; prose running round a `float:right`
     figure; a full-width line broken into runs by inline `<i>`, one of which
     crosses the gutter; a map label printed twice for an outline; and a word
     broken over the line end with an explicit hyphen and a `<br>`. Page 2 is
     the plain case: a narrow justified column with nothing beside it, which
     used to come back as nine paragraphs of one line each. See invariants
     12–15.
  3d. **A trimmed page** (`qadesh_orezany_cz.pdf`) — the same file with a crop
     box inset by 29.17 pt, which is what *Armádní generál* has. pikepdf makes
     it; Chromium cannot, because nothing a browser prints is trimmed. The test
     compares the ink on the canvas with the paragraph boxes over it, and the
     bug it catches misses by the whole 29 pt. See invariant 13.
  4. **Compressed object streams** — `pip install pikepdf`, then
     `pikepdf.open(src).save(dst, object_stream_mode=pikepdf.ObjectStreamMode.generate)`.
  5. **A custom glyph-name encoding with no `/ToUnicode`** — the one that
     actually reproduces the user's bug, because a Chromium-made PDF has a
     clean `/ToUnicode` and never will. Build it with pikepdf: a `/Type1`
     font with `/Encoding << /Differences [ 0xE8 /ccaron 0xF8 /rcaron … ] >>`
     and no `/ToUnicode`. The old reader turned `Vítězové pouště` into
     `Vítìzové pou¹tì`; PDF.js reads it correctly. Also worth having: an
     image-only "scan" with no text layer, and a file that is not a PDF.
- Prove the fix, every time: the Czech test PDF's diacritics survive into
  IndexedDB, the two-column PDFs' left column is read before the right one and
  no stored line welds the two together, a search hit paints an `.hbox` on the
  rendered canvas, and a window dragged over one column picks up nothing from
  the other.
- The selection window is driven with `page.mouse.down/move/up` over `#ovl`
  after clicking `#bPick`; the native text selection is made with a `Range` in
  `page.evaluate` and then `#selBtn` is clicked.
- Real rulebook PDFs are still the honest test. Ask for them. *Armádní generál
  — velitel zásobování* (Rexhry, Czech, 20 pages, 13 MB) was the one that found
  invariants 12–15; it is **not** in the repository and must never be (invariant
  1). Keep a copy outside the checkout and re-run it by hand after any change to
  `pdftext.js`. What it should give: page 12 ten tappable paragraphs, not
  thirty-eight; page 9's "Spojené státy americké mají loďstvo ve Východním
  Pacifiku (A) a armádu v Západních spojených státech (B)" in one piece; and a
  tap on page 12 returning the whole *Pozemní bitva* rule with "odstraňte"
  spelled as one word.
