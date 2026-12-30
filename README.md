# 📚 Rules coach

An iPhone app that reads a game's rulebook and then answers questions about it,
in Czech or English, during the game. Plus a learning mode: a summary of how the
game works, and worked examples of the rules people always get wrong.

**Open it:** <https://smao41-online.github.io/Board-Games/rules/> in **Safari** →
Share → **Add to Home Screen**.

**Status: the keyless half is built and working.** It shows rulebooks, searches
them, navigates them and translates them. It does **not** yet answer in its own
words or write examples — that needs a language model and a key, and the
decision was to build everything that works without one first.

---

## What works now

| | |
|---|---|
| **Load a rulebook** | Add a PDF from Files — iCloud Drive, an email attachment, anywhere. Several at once. Read once, kept on the phone. |
| **Read the real page** | The publisher's page, drawn from the PDF: columns, tables, icons, diagrams, all of it. Not a stripped-down copy. |
| **Search every rulebook at once** | Type `clo` or `toll` and get the passages, by book and page. Diacritics optional: `pousti` finds *poušti*. |
| **The hit is marked where it is printed** | Open a result and the word is highlighted **on the page itself**, in place. |
| **Jump to the part you need** | Every rulebook has Setup, Turn, End of game, Scoring. The app finds those headings and puts them on one row of chips. |
| **Read it in the other language** | Tap any paragraph — on the page or in the text view — and the translation appears below it. The original never disappears. |
| **A text-only view** | The same page as plain, reflowed text, in reading order, for a small screen or a heavy page. |
| **Hand it to BoardGameGeek** | When nothing in the rulebook covers the question, one button takes it to the people who argued about it for a decade. |
| **Czech and English, switchable mid-game** | The interface language and the rulebook language are separate choices, both changeable at any moment. |

All of it works **with no signal**, except translating a paragraph for the first
time. The PDF itself is never sent anywhere.

## Why the pages used to be unreadable, and what changed

The first version had a hand-written PDF text extractor — a few hundred lines
grown out of the galaxy's invoice reader. It got three things wrong, and all
three were the same mistake: a rulebook is a *designed document*, not a stream
of words.

| What you saw | Why |
|---|---|
| A wall of text with no structure | The reader kept lines and font sizes and threw away everything else: columns, tables, lists, diagrams, the lot. |
| Czech letters missing or wrong — `Vítìzové pou¹tì` | It knew WinAnsi and `/ToUnicode` and nothing else. A rulebook whose fonts use a custom encoding — which is most of them — came out mangled. |
| Two columns read as one | Lines were built from baselines alone, so the left column's line was glued to the right column's. |

The fix is **PDF.js**, Mozilla's reader, the one behind every browser's own PDF
viewer. It does both jobs at once:

- it **draws the page** on a canvas, so what is on screen is the actual rulebook;
- it gives back **every run of text with its position**, so the search index,
  the highlight and the translation all work over that same real page.

Font encodings, CID fonts and ligatures are its day job, which is where the
Czech letters come back. Reading order is not — that part is
[`rules/pdftext.js`](rules/pdftext.js): find the gutters, build lines inside each
column, read the columns left to right, and group lines into paragraphs by the
page's own leading.

> A rulebook from the previous version cannot be carried over: the only thing
> stored then was the broken text, and there is no PDF beside it to redraw from.
> The app says so once and offers to clear the old library.

## How the answering half will work

```
         rulebook PDF                    a question, in CS or EN
              │                                    │
   ┌──────────▼──────────┐              ┌──────────▼──────────┐
   │ PDF.js: the page,   │              │ find the passages   │
   │ and its text with   │─── text ────▶│ that bear on it     │
   │ positions           │   indexed    │ (keyword search)    │
   └─────────────────────┘              └──────────┬──────────┘
                                                   │ question + passages
                                        ┌──────────▼──────────┐
                                        │  relay → language   │
                                        │  model → answer      │
                                        │  with the page cited │
                                        └──────────┬──────────┘
                                                   │ nothing in the rulebook?
                                        ┌──────────▼──────────┐
                                        │ BoardGameGeek: the   │
                                        │ game's rules forum   │
                                        └──────────────────────┘
```

The rulebook is parsed **once per game**. After that the app holds the text, so
a question costs one small request — and a game you have already asked about
works with no signal at all for anything already answered.

## What the answering half still needs

**A language model, and therefore an API key.** Everything else in this project
has been free: Piper gave us a neural voice, relays gave us translation, the
galaxy needs no server. There is no free, keyless equivalent for *understanding
a rulebook and answering a question about it*. On-device models are not an
option either — an iPhone SE 1st generation has no WebGPU, and the newer ones
would need a model far larger than the 90 MB voice.

So this one costs a few cents a month, and needs:

| | What | Why |
|---|---|---|
| 1 | **An API key for a language model** — Anthropic is the obvious choice, $5 of credit lasts a very long time at Haiku prices | the answering itself |
| 2 | **A Cloudflare account** (free) | the relay that holds the key, exactly like `storyteller/worker/` |
| 3 | nothing more — **storage is settled**: the Files picker, so iCloud Drive works with no account and no API | |
| 4 | **Two or three real rulebooks** — ideally one that is a scan | the reader is tested against generated files; real publisher PDFs are the honest test |

The BoardGameGeek side needs nothing new: the project already has a `BGG_TOKEN`,
and the same relay can carry it.

### Cost, honestly

A question sends the passages that matter, not the whole book — roughly 2–4,000
tokens in, a few hundred out. At Haiku prices that is a fraction of a cent.
A summary and a set of examples for one game is a few cents, generated **once**
and then stored. Two hundred games fully prepared would be a couple of dollars,
and a game night costs essentially nothing.

## Where the PDFs live: iCloud, through Files

Chosen because it needs no account, no API key and no sign-in.
**Add a rulebook** opens the iOS Files picker, which reaches iCloud Drive and
everywhere else; several files can be picked at once.

The trade is that Apple publishes no API a web app may use, so the app cannot
*list* an iCloud folder by itself — each rulebook is picked by hand the first
time. After that it is in the app for good.

### What a rulebook costs on the phone

Drawing the real page means **keeping the PDF**, so a book now costs its PDF
plus its text:

| | A typical rulebook | A 24-page one, measured |
|---|---|---|
| the PDF | 2–8 MB | 49 kB (generated) |
| text, index and headings | 50–300 kB | 37 kB |

Safari gives a web app on the home screen roughly a gigabyte, so that is twenty
to forty rulebooks — far more than any one game night, and only the games
actually played ever get loaded. **Drop the PDF** on a book, or on all of them
under Storage, gives the space back and keeps the text, the search, the section
chips and the translation; only the drawn page goes.

**The rulebooks are never published.** They are the publishers' copyrighted
documents; private copies on a phone are ordinary, and a public web site is
not. The deploy strips any PDF before publishing, and nothing but the app
itself reaches the site.

## Both languages, switchable

The two sides are independent, and both can be flipped at any time:

- **the rulebook** may be Czech or English — whichever edition you own;
- **the answer** comes in whichever language is selected at that moment.

So an English rulebook can be answered in Czech for the family, and a Czech
rulebook answered in English for guests at the table, from the same stored text.
A language model does this natively; nothing needs translating in advance.

## Files

| File | |
|---|---|
| `rules/index.html` | the whole app — library, search, the drawn page and its overlay, the text view, translation, both languages |
| `rules/pdftext.js` | PDF.js text items → **columns, lines in reading order, paragraphs**, plus the word index, the language guess and the section headings. No dependency on PDF.js itself, which is how it is tested in node |
| `rules/vendor/` | PDF.js 3.11.174, the **legacy** build, vendored rather than fetched from a CDN — see below |
| `rules/sw.js` | offline shell, PDF.js included; never caches a translation |

### Why PDF.js 3.x legacy, and why vendored

- **3.x, not 4.x.** The 4.x builds are written with class static blocks, which
  Safari first understood in 16.4. An iPhone SE 1st generation tops out at iOS
  15, where the file would not parse at all — not one broken feature, a blank
  app. 3.11.174's legacy build has none of that syntax and carries its own
  polyfills.
- **Vendored, not a CDN.** The page on screen is drawn from the PDF, so the
  library is not an optional extra: it has to be there at the table, with no
  signal, and it must not be able to move or disappear under the app. It is
  1.5 MB, cached with the shell on first load and never fetched again.
- The standard fonts (`rules/vendor/standard_fonts/`, 800 kB) are the one thing
  fetched on demand: PDF.js asks for one only when a rulebook leans on a font
  it does not embed, and the service worker keeps whichever ones a real
  rulebook needed.

## The other apps

| Branch | |
|---|---|
| `Rules_coach` | **this one** |
| `Story_Teller` | reads a card out loud in Czech |
| `Galaxy_App` | the collection on the phone |
| `claude/board-game-database-solar-9avghh` | the database and its data |
