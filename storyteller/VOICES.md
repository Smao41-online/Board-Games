# Lepší hlasy — nastavení

The phone's own Czech voice is Zuzana in her compact form and there is nothing
better on an iPhone that Safari will hand to a web page. There are two ways
out of that, and the app will use both: whichever is available, best first.

| | Voice | Account | Signal | Cost |
|---|---|---|---|---|
| **1 · In the phone** | **Jirka** ♂ + **Kasandra** ♀, neural | none | **none, ever** | ~63 MB each |
| **2 · Azure** | **Vlasta** ♀ + **Antonín** ♂, neural | Azure + Cloudflare | every new line | free to 500k chars/month |

English words inside a Czech line — a game's title — are read by the phone's
own English voice in every case, which needs no setting up and no download.

Czech numbers and abbreviations are rewritten into words before any of the
three engines sees them (`2 pole` → *dvě pole*, `atd.` → *a tak dále*), because
espeak-ng — which both the phone's voice and Piper use for Czech — gets the
gender and the ordinals wrong. That fix applies to every engine, including
Azure, and needs no setting up either.

With both set up the app takes Azure when there is signal and the voices in the
phone when there is not. With neither, it falls back to Zuzana and says so.

---

## 1 · The voices that live in the phone — nothing to sign up for

Open Story teller → **ⓘ** → **Stáhnout**, once per voice. There are **two**,
and they are **separate downloads**: about 63 MB each, plus ~30 MB of shared
machinery the first time (the ONNX runtime and espeak-ng, both compiled to
WebAssembly). On WiFi each takes a few minutes. Then press **Zkusit** to hear
them.

| | | |
|---|---|---|
| **Jirka** | male | `cs_CZ-jirka-medium`, 63.4 MB |
| **Kasandra** | female | `cs_CZ-kasandra-medium`, 63.5 MB |

Both are from [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices)
and they are the only two Czech voices published for Piper.

After that it is **completely offline** — a board game shop with no signal, a
cellar, a plane. Nothing is sent anywhere, because nothing leaves the phone.

**One is enough.** With only Jirka there, the ♀ characters are Jirka resampled
upward and the app says `zvýšený tón`; with only Kasandra, the ♂ ones are her
dropped, `snížený tón`. Download both and every character reads in a real
voice of its own sex, and the badge drops the qualifier.

**Only one is held in memory at a time**, so the first card after changing the
reader's sex waits a few seconds for the other model to load. Two 63 MB models
live at once is more than an iPhone SE will put up with, and a story never
changes voice part-way, so the swap is paid for rarely.

They are not interchangeable under the hood. Measured on the same four
sentences at each model's own default settings, **Jirka says about 11.1
characters a second and Kasandra 15.3** — she is the brisker reader by nearly
two fifths, despite her config's `length_scale` of 1.2 against his 1.0, because
that number normalises each voice to its own natural tempo rather than to the
other's. Every character therefore slows her down where it speeds him up, and
she is played about 2 dB quieter so the story does not jump in loudness when
the reader changes sex.

Speed: on the machine this was built on it makes about **four seconds of speech
per second of thinking**, and the first sentence starts ~1.4 s after the tap
while the next one is already being made. A phone's processor is slower —
several seconds before the first sentence on an older iPhone would not be
surprising. That is the price of no account and no signal.

**It needs the megabytes kept.** iOS can clear a web app's storage if the phone
runs short, and the app would then have to fetch them again. Keeping Story
teller on the Home Screen and opening it now and then is enough to prevent that
in practice.

---

## 1b · English titles — already working, nothing to do

Piper has English voices too, but that would be another 60 MB for a handful of
words, and every iPhone already carries a good English voice. So an English run
inside a Czech clause goes to the Web Speech API instead: **en-GB** if the
phone has one, otherwise any English voice, matched to the character's sex
where the names allow it (Daniel, Arthur, Oliver ♂ · Serena, Samantha, Kate ♀).

It costs nothing, needs no download and works offline. The only setting that
affects it is which English voices iOS has installed —
**Nastavení → Přístupnost → Mluvený obsah → Hlasy → Angličtina**.

---

## 2 · Azure neural voices — if the account can be made

This is the better-sounding of the two and the only route to a real Czech
*woman* and *man*, but it needs a Microsoft account that can create an Azure
subscription. If sign-up refuses — `AADSTS90123` and friends are Microsoft
declining to issue the token, not something to click through — skip this part;
the voice above needs no account at all.

The key may never sit in the app: the page is shareable, so anyone who opened
it would have the key. It lives on a Cloudflare Worker instead — a 100-line
file in `worker/`, free, deployed once.

### Azure Speech (the voices)

1. [portal.azure.com](https://portal.azure.com) → sign up. A card is asked for
   as proof of identity; the tier below cannot bill you.
2. **Create a resource** → search **Speech** → Create.
3. On the form:
   - Region: **West Europe** (closest; any region works, note which you picked)
   - Name: anything, e.g. `storyteller-speech`
   - **Pricing tier: Free F0** ← the important one. F0 caps at 500,000
     characters a month and then simply refuses until the month turns over.
     It cannot run up a bill. (One resource per subscription may be F0.)
4. Once created → **Keys and Endpoint** → copy **KEY 1** and the **Location/Region**
   (it reads like `westeurope`).

### Cloudflare Worker (the keyholder)

On a computer with Node installed, in this repository:

```bash
cd storyteller/worker

# if the region is not westeurope, change it in wrangler.toml first
npx wrangler login          # opens the browser, free account is enough
npx wrangler secret put AZURE_KEY    # paste KEY 1 when asked, press enter
npx wrangler deploy
```

The last command prints the address:

```
https://storyteller-voice.<your-subdomain>.workers.dev
```

Nothing else is ever deployed from here. The key is stored as a secret —
`wrangler` cannot read it back, and it is not in the repository.

### The app

Open Story teller → **ⓘ** → paste the address → **Otestovat**.

It asks the relay for one sentence in Vlasta's voice and plays it. If you hear
her, it is saved and every card from then on is read by Vlasta or Antonín. If
the relay cannot be reached later — no signal, monthly limit gone — the app
falls back to the phone's own voice by itself and says so on the badge.

**Vypnout** goes back to Zuzana.

---

### What Azure costs

| | |
|---|---|
| Characters free each month | 500,000 (Azure F0) |
| A typical rules card | 250–400 characters |
| So: cards per month | ~1,500 |
| Cloudflare Worker | free tier, 100,000 requests/day |
| Past the free allowance | F0 refuses; it does not bill |

A line read a second time costs nothing: Cloudflare caches the audio, and the
app keeps its own copy, so a card in **Historie** replays with no signal at all.

### Who may use the relay

`worker.js` answers only requests from the app's own addresses, listed at the
top of the file as `ALLOWED_ORIGINS`. It accepts nothing but Czech text for the
two Czech voices, caps the text at 1,200 characters, and builds the SSML
itself, so no one can send arbitrary markup through to Azure. Add an address
there if the app ever moves.

### If the relay will not work

| What the test says | What it means |
|---|---|
| `relay 403` | the address you opened the app from is not in `ALLOWED_ORIGINS` |
| `relay 500` + "nastav AZURE_KEY" | `wrangler secret put AZURE_KEY` was not run |
| `relay 401` from Azure | wrong key, or the key belongs to another region |
| `vyčerpaný limit` (429) | the month's 500,000 characters are gone, or too many requests in one minute |
| nothing at all | the Worker is not deployed, or the address has a typo |
