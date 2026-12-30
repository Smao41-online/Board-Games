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

### Three engines

**The phone's own voice** is what it starts with, and on an iPhone that means
exactly one Czech voice — **Zuzana**, female, in her compact form. There is no
Czech male voice on an iPhone to switch to, so the ♂ variants take Zuzana and
drop the pitch, and the app says `snížený tón` rather than pretending
otherwise. iOS does offer an Enhanced download
(**Nastavení → Přístupnost → Mluvený obsah → Hlasy → Čeština**) but Safari
generally does not hand it to a web page.

**Jirka, in the phone** — a neural Czech male voice that runs on the device
itself: no account, no key, **no signal, ever**. ⓘ → **Stáhnout hlas**, ~90 MB
once over WiFi, and after that the app can read a card in a shop with no bars
at all. He is the only Czech voice published for Piper, so ♀ is Jirka resampled
upward (`zvýšený tón`) — the mirror of what Zuzana does for ♂. It thinks for a
second or two per sentence, with the next one always being made while the
current one plays.

**Vlasta and Antonín, from Azure** — a real Czech woman and man, the best of
the three, free at the volume a game night uses, but they need a Microsoft
account that can create an Azure subscription (and a Cloudflare Worker to hold
the key, because a shareable page cannot). **See [VOICES.md](VOICES.md)**.

With both set up the app takes Azure when there is signal and Jirka when there
is not. With neither, Zuzana. The badge always names who actually read.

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
| Speaking, Jirka | ~90 MB once, then never again |
| Speaking, Azure voices | the first time a clause is read; cached after that |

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
| `sw.js` | offline shell; keeps the recognition engine and the voice machinery |
| `piper-worker.js` | the offline voice — espeak-ng + a VITS model, off the main thread |
| `manifest.webmanifest`, `icon-*.png` | home-screen install |
| `worker/worker.js` | the relay that holds the Azure key — deployed, not served |
| `VOICES.md` | how to set the neural voices up |
