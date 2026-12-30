# Rules coach — project context

An iPhone app (SE and newer) that shows a game's rulebook PDF as the publisher
set it, searches every rulebook at once and marks the hit on the page, answers
players' questions in Czech or English, falls back to BoardGameGeek when the
rulebook does not cover the question, and teaches a game through a summary and
worked examples. Lives on branch **`Rules_coach`** — develop, commit and push
there. This is an orphan branch: it shares no history with the galaxy or the
other apps, and nothing from them belongs here.

**Read `README.md` first.** The keyless half is built and working: load a PDF,
read the real page, search every rulebook, jump to a section, translate a
paragraph, hand the question to BGG, in Czech or English. The answering half
(explain in its own words, write an example) is not built, by decision — it
needs a model key.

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
| `rules/pdftext.js` | PDF.js text items → gutters, columns, lines in reading order, paragraphs; plus the word index, the language guess and the section headings. Takes the plain objects `getTextContent()` returns and nothing else, so it runs in node (`module.exports`) and is tested there. |
| `rules/vendor/` | PDF.js 3.11.174 legacy, vendored: `pdf.min.js`, `pdf.worker.min.js`, `standard_fonts/`. Do not upgrade without reading invariant 6. |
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
- **No model, by decision.** Everything that works without a key was built
  first. When a key arrives: a Cloudflare Worker holds it, exactly as
  `storyteller/worker/worker.js` holds the Azure key, and the retrieval is
  already there — the index picks the pages, those pages become the context.
- **Two independent languages**, both switchable mid-game: the rulebook's
  (detected) and the interface's (chosen). Every string is in `T`.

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
6. **PDF.js stays on the 3.x legacy build until the SE 1st generation is
   dropped.** 4.x uses class static blocks (Safari 16.4) and
   `Promise.withResolvers`; on iOS 15 the file does not parse, so the app is
   blank rather than degraded. 3.11.174's legacy build has neither. It does
   call `Array.prototype.at`, which iOS 15.0–15.3 lacks and core-js does *not*
   polyfill in that bundle — `index.html` shims `at` and `Object.hasOwn` before
   loading it.
7. **No look-behind in a regex.** An iPhone SE 1st generation is on iOS 15 and
   cannot parse one — the whole script fails to load, not just that function.
   `sentences()` is hand-written for this reason.
8. **Czech plurals are 1 / 2–4 / 5+** — "3 strany", not "3 stran". `nPages`,
   `nWords` and `nBooks` in `T` do it; do not interpolate a bare noun.
9. **Marking a hit and clipping a snippet are two functions.** `markAll()`
   marks and never shortens — the reader uses it. `snippet()` clips to a window
   around the hit and is only for search results. Using `snippet()` in the
   reader truncates paragraphs with an ellipsis, which is how the page became
   unreadable the first time it was tried.
10. **A nested dictionary needs brace counting, a `/Length` is the only safe
    stream length, and an InDesign rulebook hides its page tree in `/ObjStm`.**
    These were the hand-written reader's scars; PDF.js handles all three. They
    are kept here because the object-stream case is still worth testing against
    — it is what every publisher PDF looks like.

## Testing

- Syntax: extract `<script>…</script>` to a .js file and `node --check` it;
  same for `pdftext.js` and `sw.js`. Grep for `(?<` while you are there.
- `pdftext.js` runs in node: `require('./rules/vendor/pdf.min.js')` with
  `GlobalWorkerOptions.workerSrc` pointed at the vendored worker gives a fast
  loop for the column and paragraph logic, with no browser.
- Playwright: `executablePath:'/opt/pw-browsers/chromium'`,
  `devices['iPhone SE']`. Serve with `python3 -m http.server 8755`, load
  `http://localhost:8755/rules/index.html`, drive the picker with
  `page.setInputFiles`. Mock the relay with `ctx.route`; never measure
  bandwidth while intercepting, because routing disables the HTTP cache.
- Test rulebooks are generated. Five kinds, and each one catches something:
  1. **English, single column** — Playwright `page.setContent(html)` then
     `page.pdf({format:'A4'})`.
  2. **Czech, single column, heavy diacritics** (`poušti`, `přízně`, `vítěz`).
  3. **Two columns** — the reading-order case. Chromium `column-count:2` with a
     `column-span:all` title.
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
  IndexedDB, the two-column PDF's left column is read before its right one, and
  a search hit paints an `.hbox` on the rendered canvas.
- Real rulebook PDFs are still the honest test. Ask for them.
