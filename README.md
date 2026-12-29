# 📚 Rules coach

An iPhone app that reads a game's rulebook and then answers questions about it,
in Czech or English, during the game. Plus a learning mode: a summary of how the
game works, and worked examples of the rules people always get wrong.

**Open it:** <https://smao41-online.github.io/Board-Games/rules/> in **Safari** →
Share → **Add to Home Screen**.

**Status: the keyless half is built and working.** It reads rulebooks, searches
them, navigates them and translates them. It does **not** yet answer in its own
words or write examples — that needs a language model and a key, and the
decision was to build everything that works without one first.

---

## What works now

| | |
|---|---|
| **Load a rulebook** | Add a PDF from Files — iCloud Drive, an email attachment, anywhere. Several at once. Read once, kept on the phone. |
| **Search every rulebook at once** | Type `clo` or `toll` and get the passages, by book and page, with the word marked. Diacritics optional: `pousti` finds *poušti*. |
| **Jump to the part you need** | Every rulebook has Setup, Turn, End of game, Scoring. The app finds those headings and puts them on one row of chips. |
| **Read it in the other language** | Tap any paragraph and the translation appears underneath it — the original never disappears. Free services, no key. |
| **Hand it to BoardGameGeek** | When nothing in the rulebook covers the question, one button takes it to the people who argued about it for a decade. |
| **Czech and English, switchable mid-game** | The interface language and the rulebook language are separate choices, both changeable at any moment. |

All of it works **with no signal**, except translating a paragraph for the first
time. The PDF itself is never sent anywhere.

## How the answering half will work

```
         rulebook PDF                    a question, in CS or EN
              │                                    │
   ┌──────────▼──────────┐              ┌──────────▼──────────┐
   │ text, in the browser│              │ find the passages   │
   │ (rules/pdf.js, or   │─── text ────▶│ that bear on it     │
   │  OCR if it's a scan)│   indexed    │ (keyword search)    │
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

Chosen because it needs no account, no API key and no sign-in on the phone.
**Add a rulebook** opens the iOS Files picker, which reaches iCloud Drive and
everywhere else; several files can be picked at once.

The trade is that Apple publishes no API a web app may use, so the app cannot
*list* an iCloud folder by itself — each rulebook is picked by hand the first
time. After that it is in the app for good.

The heavy part happens once: what is kept is the **text**, not the PDF. A
rulebook is a few hundred kilobytes of text against several megabytes of PDF,
and only the games actually played ever get loaded.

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
| `rules/index.html` | the whole app — library, search, reader, translation, both languages |
| `rules/pdf.js` | PDF → text **page by page**, no library, offline. Grown from the galaxy's invoice reader and given what a rulebook needs: a real page-tree walk, per-page fonts, and compressed object streams (`/ObjStm`), which is how every InDesign-made rulebook is built. |
| `rules/pdf-worker.js` | parsing off the main thread, plus the word index, the language guess and the section headings |
| `rules/sw.js` | offline shell; never caches a translation |

## The other apps

| Branch | |
|---|---|
| `Rules_coach` | **this one** |
| `Story_Teller` | reads a card out loud in Czech |
| `Galaxy_App` | the collection on the phone |
| `claude/board-game-database-solar-9avghh` | the database and its data |
