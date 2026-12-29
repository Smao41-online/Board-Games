# Lepší hlasy — nastavení (Azure + Cloudflare)

The phone's own Czech voice is Zuzana in her compact form and there is nothing
better on an iPhone that Safari will hand to a web page. Azure has proper
neural Czech — **Vlasta** (woman) and **Antonín** (man) — and gives away half a
million characters a month, which is more cards than anyone reads in a year.

The key may never sit in the app: the page is shareable, so anyone who opened
it would have the key. It lives on a Cloudflare Worker instead — a 100-line
file in `worker/`, free, deployed once.

Thirty minutes, two accounts, and then the app just sounds better.

---

## 1 · Azure Speech (the voices)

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

## 2 · Cloudflare Worker (the keyholder)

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

## 3 · The app

Open Story teller → **ⓘ** → paste the address → **Otestovat**.

It asks the relay for one sentence in Vlasta's voice and plays it. If you hear
her, it is saved and every card from then on is read by Vlasta or Antonín. If
the relay cannot be reached later — no signal, monthly limit gone — the app
falls back to the phone's own voice by itself and says so on the badge.

**Vypnout** goes back to Zuzana.

---

## What it costs

| | |
|---|---|
| Characters free each month | 500,000 (Azure F0) |
| A typical rules card | 250–400 characters |
| So: cards per month | ~1,500 |
| Cloudflare Worker | free tier, 100,000 requests/day |
| Past the free allowance | F0 refuses; it does not bill |

A line read a second time costs nothing: Cloudflare caches the audio, and the
app keeps its own copy, so a card in **Historie** replays with no signal at all.

## Who may use the relay

`worker.js` answers only requests from the app's own addresses, listed at the
top of the file as `ALLOWED_ORIGINS`. It accepts nothing but Czech text for the
two Czech voices, caps the text at 1,200 characters, and builds the SSML
itself, so no one can send arbitrary markup through to Azure. Add an address
there if the app ever moves.

## If it will not work

| What the test says | What it means |
|---|---|
| `relay 403` | the address you opened the app from is not in `ALLOWED_ORIGINS` |
| `relay 500` + "nastav AZURE_KEY" | `wrangler secret put AZURE_KEY` was not run |
| `relay 401` from Azure | wrong key, or the key belongs to another region |
| `vyčerpaný limit` (429) | the month's 500,000 characters are gone, or too many requests in one minute |
| nothing at all | the Worker is not deployed, or the address has a typo |
