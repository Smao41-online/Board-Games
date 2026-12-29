# Rules coach — project context

An iPhone app (SE and newer) that reads a game's rulebook PDF, answers players'
questions about it in Czech or English, falls back to BoardGameGeek when the
rulebook does not cover the question, and teaches a game through a summary and
worked examples. Lives on branch **`Rules_coach`** — develop, commit and push
there. This is an orphan branch: it shares no history with the galaxy or the
other apps, and nothing from them belongs here.

**Read `README.md` first.** The keyless half is built and working: load a PDF,
search every rulebook, jump to a section, translate a paragraph, hand the
question to BGG, in Czech or English. The answering half (explain in its own
words, write an example) is not built, by decision — it needs a model key.

## The sibling apps, for context

| Branch | App |
|---|---|
| `Story_Teller` | scans a card and reads it aloud in Czech. Its `worker/` is the pattern to copy for the relay, and its `sw.js` for offline caching. |
| `Galaxy_App` | the collection on the phone |
| `claude/board-game-database-solar-9avghh` | the database, the data files, the workflows |

## Files

| File | Role |
|---|---|
| `rules/index.html` | **the whole app** — library, search, reader, translation, both languages. Everything inline. |
| `rules/pdf.js` | PDF → text page by page: page-tree walk, per-page fonts, `/ObjStm` expansion. Also runs in node (`module.exports`), which is how it is tested. |
| `rules/pdf-worker.js` | parsing off the main thread + word index + language guess + section headings. |
| `rules/sw.js` | offline shell. Never caches a translation. |

## Decided, and why

- **Storage is the iOS Files picker** (so iCloud Drive works) — no account, no
  API key, no sign-in. The cost: the app cannot *list* an iCloud folder, Apple
  publishes no API for it, so each rulebook is picked by hand once. Google
  Drive was the alternative and was turned down.
- **Keep the text, not the PDF.** Pages, a token→pages index, headings and a
  language guess go into IndexedDB; the PDF is dropped.
- **No model, by decision.** Everything that works without a key was built
  first. When a key arrives: a Cloudflare Worker holds it, exactly as
  `storyteller/worker/worker.js` holds the Azure key, and the retrieval is
  already there — the index picks the pages, those pages become the context.
- **Two independent languages**, both switchable mid-game: the rulebook's
  (detected) and the interface's (chosen). Every string is in `T`.

## Hard-won invariants

0. **`/Length` is the only safe stream length.** The reader this grew from
   trimmed "trailing newlines" off stream data; compressed bytes can end in
   `0x0A`, so it truncated the stream, inflate failed, and the page came back
   empty — a Czech rulebook lost all its body text while the headings survived,
   because only one font's `/ToUnicode` was affected. Use the declared length;
   fall back to hunting `endstream` only for an indirect length, and strip at
   most one EOL.
0b. **A nested dictionary needs brace counting, not a non-greedy regex.** A
   page's `/Resources` holds `/ExtGState << … >>` before `/Font`, so the first
   `>>` ends the wrong dictionary and the fonts are never found — the text then
   decodes shifted by the subset offset ("Caravans" reads as "& D U D Y D Q V").
0c. **A rulebook from InDesign hides its page tree in `/ObjStm`.** Without
   expanding object streams the file reads as zero pages. Test any reader change
   against an object-stream PDF (`pikepdf … object_stream_mode=generate`).
0d. **No look-behind in a regex.** An iPhone SE 1st generation is on iOS 15 and
   cannot parse one — the whole script fails to load, not just that function.
   `sentences()` is hand-written for this reason.
0e. **Czech plurals are 1 / 2–4 / 5+** — "3 strany", not "3 stran". `nPages`
   and `nWords` in `T` do it; do not interpolate a bare noun.
1. **Never publish the rulebooks.** They are the publishers' copyrighted
   documents and this repository's site is public. Private cloud copies are
   fine; `gh-pages` is not. No PDF, and no extracted rulebook text, goes into a
   deployed folder.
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

## Testing

- Syntax: extract `<script>…</script>` to a .js file and `node --check` it.
- Playwright: `executablePath:'/opt/pw-browsers/chromium'`,
  `devices['iPhone SE']`. Mock the relay with `ctx.route`; never measure
  bandwidth while intercepting, because routing disables the HTTP cache.
- Real rulebook PDFs are needed to test the reader. Ask for them.
