# Lepší hlasy — nastavení

The phone's own Czech voice is Zuzana in her compact form and there is nothing
better on an iPhone that Safari will hand to a web page. There are two ways
out of that, and the app will use both: whichever is available, best first.

| | Voice | Account | Signal | Cost |
|---|---|---|---|---|
| **1 · In the phone** | **Jirka**, neural, male | none | **none, ever** | ~90 MB once |
| **2 · Azure** | **Vlasta** ♀ + **Antonín** ♂, neural | Azure + Cloudflare | every new line | free to 500k chars/month |

With both set up the app takes Azure when there is signal and Jirka when there
is not. With neither, it falls back to Zuzana and says so.

---

## 1 · The voice that lives in the phone — nothing to sign up for

Open Story teller → **ⓘ** → **Stáhnout hlas**. On WiFi it takes a few minutes:
about 90 MB, of which 60 MB is the voice itself and the rest is the machinery
(the ONNX runtime and espeak-ng, both compiled to WebAssembly). Then press
**Zkusit** to hear him.

After that it is **completely offline** — a board game shop with no signal, a
cellar, a plane. Nothing is sent anywhere, because nothing leaves the phone.

What you get is **Jirka**, the only Czech voice published for Piper, and he is a
man. The ♀ variants are Jirka resampled upward, which the app labels
`zvýšený tón` — the exact mirror of what Zuzana has to do for the ♂ ones.
It is the honest limit of free Czech speech right now: one woman from Apple,
one man from Piper.

Speed: on the machine this was built on it makes about **four seconds of speech
per second of thinking**, and the first sentence starts ~1.4 s after the tap
while the next one is already being made. A phone's processor is slower —
several seconds before the first sentence on an older iPhone would not be
surprising. That is the price of no account and no signal.

**It needs the ~90 MB kept.** iOS can clear a web app's storage if the phone
runs short, and the app would then have to fetch it again. Keeping Story teller
on the Home Screen and opening it now and then is enough to prevent that in
practice.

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
