# 📚 Rules coach

An iPhone app that reads a game's rulebook and then answers questions about it,
in Czech or English, during the game. Plus a learning mode: a summary of how the
game works, and worked examples of the rules people always get wrong.

**Open it:** <https://smao41-online.github.io/Board-Games/rules/> in **Safari** →
Share → **Add to Home Screen**. Built for an iPhone 16 on a current iOS.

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
| **Read it in the other language** | Three ways to say what to translate, and the translation appears below the page with the original above it. |
| **Tap a paragraph** | The quick one. The tap is resolved against every paragraph on the page at once — the smallest box your finger is in, or the nearest one within about five millimetres, because the gap between two paragraphs is narrower than a fingertip. |
| **Draw a window over the page** | **Vybrat** → drag a box over exactly the part you mean — half a sentence, one cell of a table, three paragraphs down one column. Whatever is printed inside it gets translated, in reading order. No guessing involved. |
| **Mark it with your finger** | In the text view the text is real text, so the iPhone's own selection handles work; mark a phrase and **Přeložit výběr** appears. |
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

### The second pass at the columns

The first fix found the gutter by projecting the page's whitespace straight
down and looking for a strip that stays empty. That works on a test page and
loses to a real rulebook, which sets its columns **4 mm** apart rather than 11
and drops banners, headings and tables across them — so the strip is
interrupted, the page reads as one column, and you get *"Přehled hry Egyptský
hráč umístí…"*: a heading from the left column welded to a line from the
right.

What works is to project only the items **narrower than 55% of the page** —
the wide ones are exactly the things that cross a gutter — and to let the
gutter be dirty, occupied in up to a fifth of the page's bands. What stops
that from inventing columns on a single-column page is not a tighter
threshold but the share-of-text check that follows it: the strip between a
bullet and its text splits the page into one band holding all the words and
one holding almost none, and that split is thrown away.

The fix is **PDF.js**, Mozilla's reader, the one behind every browser's own PDF
viewer. It does both jobs at once:

- it **draws the page** on a canvas, so what is on screen is the actual rulebook;
- it gives back **every run of text with its position**, so the search index,
  the highlight, the selection window and the translation all work over that
  same real page.

Font encodings, CID fonts and ligatures are its day job, which is where the
Czech letters come back. Reading order is not — that part is
[`rules/pdftext.js`](rules/pdftext.js): find the gutters, build lines inside each
column, read the columns left to right, and group lines into paragraphs by the
page's own leading.

Five things a publisher does that cost real work to get right, each found on a
real rulebook rather than guessed at:

| What is on the page | What it did before |
|---|---|
| A line broken into runs by inline italics, one run spanning the gutter | The line was torn in two and the halves filed in different places: "Spojené státy americké mají loďstvo ve Východním Pacifiku (" / "A) a armádu v Západních" / "spojených státech (B". Now a band is decided for the whole printed line, never run by run. |
| Type set narrower than the page | Measured against the page, every line of a justified column had "stopped short", so every line became its own paragraph. Tapping gave you a line. Now a column is measured by the longest line printed near it. |
| Prose running round a figure, so the measure changes part way down | The paragraph was cut where the picture ends. |
| A word hyphenated over the line end | "odstraň- te" — not a word, so it would not translate and could not be found. The page still shows the hyphen it prints; the paragraph, the search index and the snippets put the word back together. |
| A page set with bleed and then **trimmed**, so it does not start at (0, 0) | PDF.js draws the canvas from the trimmed corner but goes on reporting text positions in the untrimmed space. The whole overlay sat 29 points up and to the right of the words — three lines' worth: a search hit marked the margin above the line, and a tap landed on the wrong paragraph. Nothing a browser prints is trimmed, so only a publisher's file shows it. |

All of this is how the page is **read**, not a repair pass: the PDF is never
modified, there is no second copy, and PDF.js itself is stock. Every correction
runs on every page of every rulebook you add, which is why there is nothing to
turn on.

What the app does say out loud is how the reading went. Add a rulebook and it
reports back — trimmed page recognised, 14 pages set in columns, 169 broken
words put back together — and names any page that came out badly: no text
layer, paragraphs that would not join, a page reading as four or more columns.
It **reports and never refuses**: a page of a map really does read as four
columns of labels, and the useful thing is to be told which page to use
**Vybrat** on, not to have the book turned away. The flag stays on the shelf
beside the book, so it is still there a week later.

## Teaching the game, and answering a question

Everything above works with no account and no key. These two are the only
things that do not. **Naučit / Teach me** it reads the whole rulebook and writes out what the
game is, how to set it up, what you do on your turn, how it ends, and the rules
beginners get wrong — for someone who has never played a modern board game.

It runs **only when you press the button**. Never on import, never on opening a
book. One summary is one reading of the rulebook; afterwards it lives in the
phone and opens offline.

Every sentence carries the page it came from, and the page is a tap away. That
is not decoration. Before the card is shown, the app checks each page against
its own reading of the book and marks any reference it cannot back, so an
invented rule shows up as `neověřeno` instead of reading like the others. Be
clear on what the check proves: the words are on that page — not that the rule
is. Where the summary is in the other language from the rulebook, only figures
and names survive translation, so the check uses those and says so.

### Asking it something

Type a real question into **Na co se ptáte?** — "kolik karet se líže na
začátku?" — pick the game, and **Odpovědět z pravidel** answers it in the app's
own words, with each part of the answer citing the page it was read on.

The search above it is still the first thing offered, and it is free, instant
and needs no key: it finds the words and shows you the page so you read the
rule yourself. Asking costs a tap, and the button says so before you press it.

**It works an example too.** Where there is something to work through, the
answer carries one short made-up situation at the table — real numbers, named
pieces — showing the rule in use. That part is deliberately *not* from the
rulebook and the card says so; its page link goes to the rule it illustrates,
so you can check the rule rather than the example. It only uses rules the
answer already gave you, and when working an example honestly would need a rule
the book has not printed, you get no example instead of an invented one.

**When the rulebook does not say, it says so.** That is the point of the
feature rather than a caveat on it. A question the book does not settle comes
back as *"V pravidlech to není. Radši ti to neřeknu, než abych si to
vymyslel."* — no answer, no best guess — with the question handed on to
BoardGameGeek, where a question a rulebook does not answer has always gone. An
invented rule at the table is worse than no answer, so the card for "no" shows
nothing that could be mistaken for a rule.

Each answer is kept on the book, so asking the same thing again is free and
works offline, and the questions from last week's game are still there.
**Zeptat se znovu** is a deliberate new call.

The key is never in this page, because this page is public. A Cloudflare Worker
holds it; the phone stores only the Worker's address. Which model provider runs
it is a setting: **Google AI Studio** by default, because a Google account is
all it asks for, or Claude with one line changed. Deploying it is `npm install`
and three commands — see `rules/worker/README.md`.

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
  Safari first understood in 16.4. The phone was an iPhone SE 1st generation,
  which tops out at iOS 15, where the file would not parse at all — not one
  broken feature, a blank app. 3.11.174's legacy build has none of that syntax
  and carries its own polyfills. That constraint has since gone (the phone is
  an iPhone 16 now) and the upgrade is open; it is worth doing on its own,
  rather than mixed into a change that also moves the layout code.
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
