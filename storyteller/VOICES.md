# Lepší hlasy — nastavení

The phone's own Czech voice is Zuzana in her compact form and there is nothing
better on an iPhone that Safari will hand to a web page. There are three ways
out of that, and the app will use whichever is set up, best first.

| | Voice | Account | Signal | Cost |
|---|---|---|---|---|
| **1 · In the phone** | **Jirka** ♂ + **Kasandra** ♀, neural | none | **none, ever** | ~63 MB each |
| **2 · Azure** | **Vlasta** ♀ + **Antonín** ♂, neural | Azure + Cloudflare | every new line | free to 500k chars/month |
| **2b · ElevenLabs** | any two of the account's voices, neural | ElevenLabs only | every new line | free to ~10k chars/month |

Sections 2 and 2b are alternatives, not layers: switching one on switches the
other off, so the badge can never be in two minds about who is speaking.
**2b is much less work** — no Azure, no Worker, no command line — and is the
one to try if Microsoft's sign-up refuses you.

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
   **A personal Microsoft account is not enough on its own** — signing into the
   portal with one puts you in a tenant with no directory, which is
   `AADSTS50020`, *"account does not exist in tenant"*, and Microsoft documents
   that as expected behaviour. The thing that mints a tenant is going through
   **Try Azure for free** on the Azure site. Do that first.
2. **Create a resource** → search **Speech** → Create.
   Azure has renamed this family to **Foundry**, so the tiles may read
   *Azure AI Foundry* or *Foundry Tools*. Pick the **standalone Speech**
   resource, not a multi-service Foundry one: reports are that the
   multi-service resource offers only `S0` with no tier choice, and `F0` is
   what you are here for. If step 3 offers you no Free tier, back out — you
   have the wrong resource type.
3. On the form:
   - Region: any that works for your account — this project is on **Central US**,
     because West Europe would not pass sign-up checks. Note which you picked;
     the key is only valid for its own region.
   - Name: anything, e.g. `storyteller-speech`
   - **Pricing tier: Free F0** ← the important one. F0 caps at 500,000
     characters a month and then simply refuses until the month turns over.
     It cannot run up a bill. (One resource per subscription may be F0.)
4. Once created → **Keys and Endpoint** → copy **KEY 1** and the **Location/Region**
   (it reads like `westeurope`).

### Cloudflare Worker (the keyholder)

On a computer with Node installed, in this repository. **If you have already
deployed Rules coach's worker** (`rules/worker/`, `rules-coach-teach`), this is
the same three commands on the same Cloudflare account — `wrangler` is already
logged in, so you can skip `wrangler login` and this is simply a second Worker
sitting beside the first.

> **Paste these one at a time, and never with a `#` comment on the line.**
> macOS ships zsh, and an *interactive* zsh does not treat `#` as a comment
> unless `interactive_comments` is set — so a trailing comment becomes
> arguments. `cd somewhere # note` fails with *"too many arguments"* and
> **leaves you in the directory you were already in**, after which the next
> `wrangler deploy` deploys whatever Worker *that* directory holds. That is
> how Rules coach once got redeployed instead of this one. Brackets are worse
> still: `(press enter)` parses as a glob qualifier and errors with
> *"unknown file attribute"*.

The clone already has `centralus` in `wrangler.toml`; change it only if your
resource is somewhere else. Then, from the repository root:

```bash
cd storyteller/worker
pwd
npx wrangler secret put AZURE_KEY
npx wrangler deploy
```

`pwd` is there as a checkpoint — it must end in `storyteller/worker` before you
go on. `secret put` then waits for the key; paste it and press enter, and
nothing is echoed. You do not need `wrangler login` if you have deployed any
Worker on this machine before.

**Check the deploy output names `storyteller-voice`.** If it says anything
else, you were in the wrong directory and have just redeployed another Worker;
see the note above. Running `npx wrangler deploy --cwd <path-to>/storyteller/worker`
from anywhere is the way to make that impossible.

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

### The 30-day trap — read this one

> `F0` is a **pricing tier**, not a trial perk. It costs nothing, it never draws
> down the $200 promotional credit, and it does not expire with the promotion.
>
> **The subscription under it does.** Microsoft: *"Your subscription and
> services are disabled when your credit runs out or expires at the end of
> **30 days**. To continue using Azure services, you must upgrade your
> account."* That is 30 days, not the 12 months the trial advertises — the
> $200 window and the "12 months of free services" are two different clocks.
>
> So around **day 25, press Upgrade subscription** in the portal (Subscriptions
> → the trial one → *Upgrade subscription*). Upgrading to pay-as-you-go
> charges nothing while only `F0` is in use: *"as long as you have unexpired
> credit or you use only free services within the limits, you're not
> charged."* The card sits there unused.
>
> **If the app quietly falls back to Jirka or Zuzana about a month after
> setup, this is why.** It is not a fault in the relay, and the test button in
> Settings will report a 401 from Azure as if the key were wrong.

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

---

## 2b · ElevenLabs — the other real voice, no Microsoft, no relay

Use this if Azure's sign-up refuses you, which it does for some accounts with
no remedy given (`AADSTS90123` is only "the identity provider denied the
request"). It reaches a genuinely neural Czech voice with a great deal less
ceremony, because **their API answers a browser directly** — it sends
`access-control-allow-origin: *`, so there is nothing to deploy.

**No Worker, no Node, no wrangler.** Three steps:

1. Make a free account at [elevenlabs.io](https://elevenlabs.io), then
   **Profile → API key** and copy it.
2. Story teller → **ⓘ** → *Neuronové hlasy (ElevenLabs)* → paste the key →
   **Načíst hlasy**. The app asks the account which voices it has and lists
   them.
3. Pick one for **♀** and one for **♂** → **Uložit a zkusit**. If you hear it,
   it is saved.

One voice is enough: the other sex then uses it too, and the badge names it
honestly rather than pretending there are two readers.

### Why the key can live in the phone here

The Azure key cannot, because the relay is a public address and the key is the
only thing guarding it. This key is different: it is held in **this phone's own
storage**, is never written into the page, and does not travel when the app's
URL is shared. Going straight from the phone is also the *safer* way round —
see the warning below.

### What it costs, and the one real catch

| | |
|---|---|
| Free each month | ≈ 10,000 credits — a credit was formerly called a character |
| A typical rules card | ~162 characters, measured on real cards |
| So: cards per month | ~60 |
| Past the allowance | a 429, and the app reads on in the phone's voice |
| Concurrent requests, free | 2 on the quality model — the app asks for at most 2 |

> **The catch: free-tier abuse detection.** ElevenLabs disables free-tier usage
> when it sees requests from an address shared with other accounts — their help
> page names VPNs, offices and mobile-carrier address pools, and says that
> once an account is flagged "there is nothing we can do". This is exactly why
> the app calls them from the **phone** rather than through a Cloudflare
> Worker: a Worker's address is data-centre space shared with the whole
> internet, which is the likeliest thing there is to be flagged. Even so, a
> mobile network can share addresses. If it happens, the fix is their paid
> Starter plan, which is immune to it.

### What the app sends

`POST https://api.elevenlabs.io/v1/text-to-speech/<voice>?output_format=mp3_24000_48`,
key in the `xi-api-key` header, model `eleven_multilingual_v2` — the quality
model, not Flash, because naturalness is the entire reason for this route.

Two details that matter and are easy to get wrong:

- **`language_code` is never sent.** The documentation says it "is not
  supported for multilingual_v2 models", and sending it is a 400. The model
  takes the Czech from the text.
- **`previous_text` carries the clause before.** The app synthesises a clause
  at a time and glues the clips together, and that parameter exists for
  "concatenating together multiple generations" — it lets the voice keep its
  intonation across the seam instead of restarting flat every clause.

The Czech number fix applies here as it does everywhere: `2 pole` reaches the
voice as *dvě pole*.

### If ElevenLabs will not work

| What it says | What it means |
|---|---|
| `klíč odmítnut` (401) | wrong key, or it was revoked |
| `vyčerpaný limit` (429) | the month's credits are gone — or the free tier is flagged |
| `účet nemá žádné hlasy` | the account has no voices at all; add one on their site |
| nothing happens | no signal; the app falls back on its own |

---

### If the relay will not work

| What the test says | What it means |
|---|---|
| `relay 403` | the address you opened the app from is not in `ALLOWED_ORIGINS` |
| `relay 500` + "nastav AZURE_KEY" | `wrangler secret put AZURE_KEY` was not run |
| `relay 401` from Azure | wrong key, or the key belongs to another region |
| `vyčerpaný limit` (429) | the month's 500,000 characters are gone, or too many requests in one minute |
| nothing at all | the Worker is not deployed, or the address has a typo |
