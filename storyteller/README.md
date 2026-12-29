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

### Two engines

**The phone's own voice** is what it starts with, and on an iPhone that means
exactly one Czech voice — **Zuzana**, female, in her compact form. There is no
Czech male voice on an iPhone to switch to, so the ♂ variants take Zuzana and
drop the pitch, and the app says `snížený tón` rather than pretending
otherwise. iOS does offer an Enhanced download
(**Nastavení → Přístupnost → Mluvený obsah → Hlasy → Čeština**) but Safari
generally does not hand it to a web page.

**Neural voices** — **Vlasta** (♀) and **Antonín** (♂), proper Azure Czech, a
different league, and free at the volume a game night uses. They need a
one-time setup because the key cannot live in a shareable page: it sits on a
small Cloudflare Worker in `worker/`. **See [VOICES.md](VOICES.md)** — half an
hour, two free accounts, and then ⓘ → paste the address → Otestovat.

With them switched on the app also:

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
| Speaking, neural voices | the first time a clause is read; cached after that |

Translation tries three free services in turn — MyMemory, Lingva, then Google
through a relay — and falls back to reading the original aloud if all three are
down. None of them needs a key or an account.

## Known limits

- **Silent switch.** iOS silences *speech* with the ring/silent switch on some
  versions. If nothing is heard, that is the first thing to check. The neural
  voices play through the media channel, which the switch usually leaves alone.
- **Glossy cards and screens** read badly. Matte card, no flash reflection,
  phone close, plenty of light.
- **Free translators are approximate** and know nothing about board game
  vocabulary: "draw a card" may come out as drawing with a pencil. The original
  is always one tap away under *Původní text*.
- **English by default.** German, French and Polish can be chosen on the
  transcript screen.
- Czech cards need no translation and are not the point of this app; scan them
  and the translator will mostly hand the text back unchanged.

## Files

| File | |
|---|---|
| `index.html` | the whole app |
| `sw.js` | offline shell, and it keeps the recognition engine after first use |
| `manifest.webmanifest`, `icon-*.png` | home-screen install |
| `worker/worker.js` | the relay that holds the Azure key — deployed, not served |
| `VOICES.md` | how to set the neural voices up |
