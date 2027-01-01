# 📖 Story teller — the card, read out loud in Czech

Point the phone at the rules text on a card, and it is read to the table in
Czech, in the voice you picked. Built for an iPhone SE and anything newer.

**Open:** <https://smao41-online.github.io/Board-Games/storyteller/> in **Safari**
→ Share → **Add to Home Screen**. The camera only works over `https`, so it has
to be the link, not a file on disk.

## The order of things

1. **Pick the voice first** — the app asks for it before it will scan anything,
   because the character changes how the text is cut up, not just how it sounds.
2. **Frame the rules text** in the dashed window. Just the text, not the picture.
3. **Check the transcript.** Recognition on a busy card is never certain, and a
   mistranslated rule is worse than a slow one. Fix it here; it takes seconds.
4. **Listen.** The sentence being read is highlighted, so a player can follow.

Anything already read is kept in **Historie**, translation included — those
replay with no connection at all.

## The six voices

| | ♀ / ♂ | |
|---|---|---|
| 🎭 **Dramatický** | both | slow, low, long silences between sentences |
| 🤪 **Vtipný** | both | fast, high, and the pitch bounces from clause to clause |
| 🧚 **Pohádkový** | both | even bedtime pace, slows down on the last line |

A character is not only a pitch setting. The text is cut into clauses and the
app chooses the **silence between them** — 560 ms for the dramatic reader,
120 ms for the funny one. That timing is most of what the ear actually hears.

## Numbers, read as Czech actually says them

The engines all lean on espeak-ng to turn Czech text into sounds, and its
number handling is wrong in a way a Czech player hears instantly. A rules card
is mostly numbers, so the app puts the text right before any voice sees it:

| On the card | espeak would say | what you hear now |
|---|---|---|
| `2 pole` | dva pole | **dvě** pole |
| `2 karty` | dva karty | **dvě** karty |
| `1 kartu` | jeden kartu | **jednu** kartu |
| `2. kartu` | dva kartu | **druhou** kartu |
| `atd.` | á té dé | a tak dále |
| `č. 2` | če — *and the sentence broke in half* | číslo dvě |
| `2-4 hráče` | dva čtyři hráče | dva **až** čtyři hráče |

Only **one** and **two** take a gender in Czech, so the whole problem is
knowing the gender of the word after the digit. A rules card's vocabulary is
small, so the app simply looks it up — and a word it does not know keeps its
digit, because a wrong guess is worse than what espeak already does. The text
on screen is untouched: you still read `2 pole`.

## English words inside the Czech

A card keeps the game's title in English on purpose, and a Czech voice spelling
out `Ticket to Ride` with Czech phonetics is painful. So each clause is cut
once more, into runs of one language, and the English runs are handed to the
phone's own **English** voice (en-GB first — the table has UK players at it)
while the Czech ones stay with whichever Czech engine is reading. The badge
says `🇬🇧 názvy anglicky` when a card has any.

> Zahraj kartu **"Ticket to Ride"** a posuň se o dvě pole.
> ⟶ Czech voice · *English voice* · Czech voice

It errs towards Czech, deliberately: reading a Czech word in English sounds far
worse than missing an English one. A run turns English only when **two**
independent signals agree — it is in quotes, it is capitalised mid-sentence, it
contains letters Czech does not use (`w`, `q`, `th`, `oo`, `ee`, `ay`…), or it
is a word that only ever belongs to English — and only when nothing in it
carries a Czech diacritic. Capitalisation alone never does it, because Czech
proper nouns are capitalised too: *Praha* and *Jan Novák* stay Czech. So
`"Pandemic"` in quotes is read in English, a bare `Pandemic` is not.

If the whole line is English — which is what happens when no translator
answered and the original is being read — all of it goes to the English voice.

### Three engines

**The phone's own voice** is what it starts with, and on an iPhone that means
exactly one Czech voice — **Zuzana**, female, in her compact form. There is no
Czech male voice on an iPhone to switch to, so the ♂ variants take Zuzana and
drop the pitch, and the app says `snížený tón` rather than pretending
otherwise. iOS does offer an Enhanced download
(**Nastavení → Přístupnost → Mluvený obsah → Hlasy → Čeština**) but Safari
generally does not hand it to a web page.

**Jirka ♂ and Kasandra ♀, in the phone** — two neural Czech voices that run on
the device itself: no account, no key, **no signal, ever**. ⓘ → **Stáhnout**,
~63 MB each (plus ~30 MB of shared machinery the first time), over WiFi; after
that the app can read a card in a shop with no bars at all.

They are **downloaded separately** and one is enough: with only one there, the
other sex is that voice resampled, labelled `zvýšený tón` / `snížený tón`, as
it has always been. With both, each sex reads in a real voice of its own and
the label says simply *Jirka* or *Kasandra*.

Only one of the two is held in memory at a time, so changing the reader's sex
costs a few seconds while the other model loads — a story never changes voice
part-way, and two models at once is more than a small phone will stand. Each
sentence takes a second or two to think about, with the next one always being
made while the current one plays.

**Vlasta and Antonín, from Azure** — a real Czech woman and man, the best of
the three, free at the volume a game night uses, but they need a Microsoft
account that can create an Azure subscription (and a Cloudflare Worker to hold
the key, because a shareable page cannot). **See [VOICES.md](VOICES.md)**.

**A voice from ElevenLabs** — the second route to a real one, and the one that
needs no Microsoft and no relay at all. Their API answers a browser directly,
so the app calls it from the phone with a key you paste into Settings; the key
stays in that phone and never reaches the shared page. You pick which of the
account's voices reads ♀ and which reads ♂. Free is about 10,000 characters a
month, roughly sixty cards, and the app drops back to the phone's voice when
they run out. **See [VOICES.md](VOICES.md)**.

With any of them set up the app takes the neural voice when there is signal and
the voices in the phone when there is not. With none, Zuzana. The badge always
names who actually read — including the ElevenLabs voice by its own name.

With a neural engine the app also:

- **shapes the audio** in Web Audio — a room around the dramatic reader, a nudge
  in tempo for the funny one — which the speech API cannot do at all;
- **keeps the spoken audio**, so a card in Historie replays with the real voice
  and no signal;
- **falls back to Zuzana by itself** when the relay cannot be reached, and says
  so on the badge instead of going silent.

## What needs a connection

| | |
|---|---|
| Reading text from the picture | ~4 MB the first time (the engine), then never again |
| Translating | **every time** — unless that card is already in Historie |
| Speaking, phone voice | never, it is on the phone |
| Speaking, Jirka / Kasandra | ~63 MB each, once, then never again |
| Speaking an English title | never, it is the phone's own English voice |
| Speaking, Azure voices | the first time a clause is read; cached after that |
| Speaking, ElevenLabs voice | the first time a clause is read; cached after that |

Translation tries three free services in turn — MyMemory, Lingva, then Google
through a relay — and falls back to reading the original aloud if all three are
down. None of them needs a key or an account.

## Known limits

- **Silent switch.** iOS silences *speech* with the ring/silent switch on some
  versions. If nothing is heard, that is the first thing to check. The neural
  voices play through the media channel, which the switch usually leaves alone.
- **An unknown noun keeps its digit.** The app knows the words a rules card
  normally uses (karta, pole, bod, kostka, mince, kolo, figurka…). After an
  unusual one, `1` and `2` are read as espeak reads them, which may be the
  wrong gender. Writing the number out in the transcript (step 3) fixes that
  card.
- **Glossy cards and screens** read badly. Matte card, no flash reflection,
  phone close, plenty of light.
- **Free translators are approximate** and know nothing about board game
  vocabulary: "draw a card" may come out as drawing with a pencil. The original
  is always one tap away under *Původní text*.
- **English by default.** German, French and Polish can be chosen on the
  transcript screen.
- **An English title is only found when it announces itself.** In quotes, or
  capitalised with a tell-tale letter in it. A bare `Ticket to Ride` with no
  quotes is read in Czech — the alternative, guessing, would mangle Czech names
  instead, which is worse. Putting the title in quotes in the transcript (step
  3) is enough to fix any particular card.
- Czech cards need no translation and are not the point of this app; scan them
  and the translator will mostly hand the text back unchanged.

## Files

| File | |
|---|---|
| `index.html` | the whole app |
| `sw.js` | offline shell; keeps the recognition engine and the voice machinery |
| `piper-worker.js` | the offline voice — espeak-ng + a VITS model, off the main thread |
| `manifest.webmanifest`, `icon-*.png` | home-screen install |
| `worker/worker.js` | the relay that holds the Azure key — deployed, not served |
| `VOICES.md` | how to set the neural voices up |
