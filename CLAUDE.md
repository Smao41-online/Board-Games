# Rules coach — project context

An iPhone app (SE and newer) that reads a game's rulebook PDF, answers players'
questions about it in Czech or English, falls back to BoardGameGeek when the
rulebook does not cover the question, and teaches a game through a summary and
worked examples. Lives on branch **`Rules_coach`** — develop, commit and push
there. This is an orphan branch: it shares no history with the galaxy or the
other apps, and nothing from them belongs here.

**Read `README.md` first** — it holds the design and the open decisions. The app
is not built yet.

## The sibling apps, for context

| Branch | App |
|---|---|
| `Story_Teller` | scans a card and reads it aloud in Czech. Its `worker/` is the pattern to copy for the relay, and its `sw.js` for offline caching. |
| `Galaxy_App` | the collection on the phone |
| `claude/board-game-database-solar-9avghh` | the database, the data files, the workflows |

## What is decided

- **PDF → text in the browser**, no library: `rules/pdf.js`, lifted from the
  galaxy's invoice reader. A scan has no text layer — fall back to OCR
  (tesseract, as Story teller does) or say so plainly; never pretend.
- **Parse once per game, keep the text.** The PDFs stay in cloud storage; the
  app stores extracted text, so a prepared game answers with little or no
  network.
- **The key never ships in the page.** A Cloudflare Worker holds the model key
  and the `BGG_TOKEN`, exactly as `storyteller/worker/worker.js` holds the Azure
  key: origin-locked, input-capped, no arbitrary payload forwarded.
- **Two independent languages**: the rulebook's and the answer's, each
  switchable at any time. The model reads one and answers in the other.

## What is NOT decided — ask before building on either

1. **Where the PDFs live.** Google Drive (a link-shared folder is listable with
   a plain API key) vs iCloud (no API; the Files picker, one file at a time).
   This changes the whole ingest path.
2. **Which model and whose key.** No key means no app: there is no free,
   keyless way to answer a rules question, and no on-device option on an
   iPhone SE 1st gen (no WebGPU).

## Invariants to carry over from the sibling apps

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
