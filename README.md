# 📚 Rules coach

An iPhone app that reads a game's rulebook and then answers questions about it,
in Czech or English, during the game. Plus a learning mode: a summary of how the
game works, and worked examples of the rules people always get wrong.

**Status: planned, not built.** This branch holds the design and the one piece
that was already solved — the PDF text reader, lifted from the galaxy's invoice
importer (`rules/pdf.js`).

---

## How it will work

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

## What this app needs that the others did not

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
| 3 | **A decision on where the PDFs live** — see below | 700+ rulebooks will not fit in the app |
| 4 | **Two or three sample rulebooks** — one Czech, one English, ideally one that is a scan | so the reader is built against real files, not guesses |

The BoardGameGeek side needs nothing new: the project already has a `BGG_TOKEN`,
and the same relay can carry it.

### Cost, honestly

A question sends the passages that matter, not the whole book — roughly 2–4,000
tokens in, a few hundred out. At Haiku prices that is a fraction of a cent.
A summary and a set of examples for one game is a few cents, generated **once**
and then stored. Two hundred games fully prepared would be a couple of dollars,
and a game night costs essentially nothing.

## Where the PDFs live

700+ rulebooks is 2–5 GB. They cannot live in the app, and they should not live
in this repository — they are the publishers' copyrighted documents, and this
repository's site is public. Personal copies in a private cloud folder are a
normal thing to have; putting them on a public web site is republishing them.

| Option | Listing a folder | Works on the phone | What it costs you |
|---|---|---|---|
| **Google Drive**, folder shared by link | **yes**, via the Drive API with a plain API key | yes | a Google account + a free API key |
| **iCloud Drive** | no API at all | yes, through the Files picker | nothing — but you pick each file by hand |
| **Dropbox** | yes, with an app registration | yes | a Dropbox app key |

Recommended: **Google Drive**. One folder, shared read-only by link, and the app
lists it and fetches a rulebook by name — no sign-in on the phone, because the
relay holds the API key. iCloud cannot do that: Apple publishes no API a web app
can use, so iCloud means tapping through the Files picker for each new game.

Either way the heavy part happens once: after a rulebook is read, the app keeps
the **text**, not the PDF. Seven hundred rulebooks as text is about 50 MB, and
only the games you actually ask about ever get parsed.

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
| `rules/pdf.js` | PDF → text, no library, works offline. Lifted from the galaxy's invoice reader: object scan → FlateDecode via `DecompressionStream` → ToUnicode CMap → text positioning. Handles Type0/CIDFontType2 and WinAnsi. |

## The other apps

| Branch | |
|---|---|
| `Rules_coach` | **this one** |
| `Story_Teller` | reads a card out loud in Czech |
| `Galaxy_App` | the collection on the phone |
| `claude/board-game-database-solar-9avghh` | the database and its data |
