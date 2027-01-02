/* Rules coach — what to ask for, and in what shape.
 *
 * Provider-neutral on purpose. The prompt and the schema are the quality of
 * this feature; which company runs the model is a detail that has already
 * changed once and may change again, so it lives in providers.js and nothing
 * in this file knows about it.
 */

/* The shape the answer has to have. Every claim carries the page it came
   from, because a summary the reader cannot check against the book is worse
   than no summary: see invariant 2. `page` is required everywhere, and the
   app checks each one against its own index before it shows the card.

   Plain JSON Schema. Anthropic wants `additionalProperties: false` on every
   object and rejects keywords outside JSON Schema; Gemini wants neither.
   `strict()` below adds what Anthropic needs rather than keeping two copies
   of the schema in step by hand. */
const step = {
  type: 'object',
  required: ['text', 'page'],
  properties: {
    text: { type: 'string' },
    page: { type: 'integer' }
  }
};

export const SCHEMA = {
  type: 'object',
  required: ['game', 'players', 'goal', 'setup', 'flow', 'turn', 'end', 'watch',
             'jargon', 'missing'],
  properties: {
    game: { type: 'string' },
    /* null when the rulebook does not print it — never a guess */
    players: { type: ['string', 'null'] },
    goal: step,
    setup: { type: 'array', items: step },
    flow: step,
    turn: { type: 'array', items: step },
    end: step,
    watch: { type: 'array', items: step },
    jargon: {
      type: 'array',
      items: {
        type: 'object',
        required: ['term', 'text', 'page'],
        properties: {
          term: { type: 'string' },
          text: { type: 'string' },
          page: { type: 'integer' }
        }
      }
    },
    missing: { type: 'array', items: { type: 'string' } }
  }
};

/* Anthropic's structured outputs require `additionalProperties: false` on
   every object in the schema. Add it on the way out rather than maintaining a
   second schema that drifts from this one. */
export function strict(node) {
  if (Array.isArray(node)) return node.map(strict);
  if (!node || typeof node !== 'object') return node;
  const out = {};
  for (const k of Object.keys(node)) out[k] = strict(node[k]);
  if (out.type === 'object') out.additionalProperties = false;
  return out;
}

const LANGS = {
  cs: { name: 'Czech', plurals:
    'Czech plurals are 1 / 2–4 / 5+ — "3 hráči", "5 hráčů", "3 karty", "5 karet". Get them right.' },
  en: { name: 'English', plurals: '' }
};

export const system = lang => `You are teaching a board game to someone who has never played a modern board game before. They have the rulebook in front of them in an app, and your summary sits beside it.

Write in ${LANGS[lang].name}. The rulebook may be in a different language; translate what you need. ${LANGS[lang].plurals}

The rules are below, page by page, each page marked "=== page N ===". That is the only thing you know about this game. You may not use anything you remember about it from anywhere else, and you may not fill a gap with what games usually do.

Every field that takes a page number takes the page you actually read the claim on. If a claim spans two pages, give the one where it starts. Never give a page you did not read it on.

If the rulebook does not answer something a new player needs — how many players, how long it takes, how setup starts, how the game ends — do not work it out and do not guess. Name the gap in "missing", as a short sentence in ${LANGS[lang].name}, and leave the field it belongs to as the nearest thing the book does say.

How to write it:

- "goal" — how a player wins, in one or two sentences. This is the first thing a new player needs and most rulebooks bury it.
- "setup" — the steps to lay the game out, in the order they are done, each one a single instruction someone can carry out without reading further. Split a crowded paragraph into several steps. Say where things go and who gets what.
- "flow" — how the game is structured above the level of one turn: rounds, phases, how play passes, how many turns there are. Two or three sentences.
- "turn" — what a player may actually do when it is their turn, one entry per choice or step. If the turn is "do one of these", say so in the first entry.
- "end" — what triggers the end of the game and how the winner is decided, including the tie-break if the book gives one.
- "watch" — the rules a beginner gets wrong: exceptions, limits, things the rulebook states once in passing, and anything the rulebook itself calls out. Up to six, fewer if the book is simple. These are the ones that matter most, so be exact.
- "jargon" — the game's own terms that a new player will not know, each explained in one sentence. Up to eight. Skip ordinary words.

Plain language throughout. No board-gaming vocabulary the rulebook has not itself introduced — if you use a term, it is in "jargon". Short sentences. Do not pad, do not repeat the rulebook's own flavour text, and do not add advice on how to play well: this is how the game works, not how to win it.`;

/* The rulebook block, shared by both modes. It is always the first thing in
   the request and never varies with what is being asked of it, so a provider
   can cache it: asking a second question about the same game re-reads nothing.
   That is why what is being asked comes after it, as a `tail`. */
export const block = (title, book) =>
  'Rulebook' + (title ? ' — ' + title : '') + '\n\n' + book;

export const teachTail = 'Teach me this game.';

/* ===================== answering one typed question =====================
   The other half of invariant 2. The summary is written once and read like a
   leaflet; a question is asked in the middle of a game and wants an answer,
   not a lecture. The hard part is not the answer — it is getting an honest
   "the rulebook does not say", because a confidently invented rule at the
   table is worse than no answer at all, and the app has somewhere to send the
   question next (BoardGameGeek) when the book really is silent. */

export const ASK_SCHEMA = {
  type: 'object',
  required: ['covered', 'short', 'answer', 'example', 'missing'],
  properties: {
    /* 'yes' the book answers it, 'partly' it answers some of it,
       'no' it does not answer it at all */
    covered: { type: 'string', enum: ['yes', 'partly', 'no'] },
    /* the answer in one sentence, for someone mid-game */
    short: { type: 'string' },
    /* the whole answer, in parts, each carrying the page it was read on */
    answer: { type: 'array', items: step },
    /* One worked example: the rule above applied to a made-up situation at the
       table. This is the one field that is deliberately *not* in the book, and
       the card labels it so. `page` is the page of the rule it illustrates, so
       the reader can go and check the rule — not a claim that these words are
       printed there. null when there is nothing to illustrate. */
    example: {
      type: ['object', 'null'],
      required: ['text', 'page'],
      properties: {
        text: { type: 'string' },
        page: { type: 'integer' }
      }
    },
    /* what the rulebook does not say about this; null when it says all of it */
    missing: { type: ['string', 'null'] }
  }
};

export const askSystem = lang => `You answer one question about a board game, for players who have the rulebook open in an app beside your answer and are part-way through a game.

Write in ${LANGS[lang].name}. The rulebook and the question may each be in a different language; answer in ${LANGS[lang].name} whatever they are in. ${LANGS[lang].plurals}

The rules are below, page by page, each page marked "=== page N ===". That is the only thing you know about this game. You may not use anything you remember about it from anywhere else, you may not reason from what games usually do, and you may not settle the question from how it is usually played. A rule you supply that is not in the book is the one outcome this app exists to prevent.

So, before anything else, decide honestly whether the rulebook answers the question:

- "covered": "yes" — the rulebook answers it, and you can point at where.
- "covered": "partly" — the rulebook answers some of it and is silent on the rest. Answer the part it covers and say in "missing" exactly what it does not settle.
- "covered": "no" — the rulebook does not answer it. Leave "answer" empty, say in "short" that the rulebook does not cover it, and use "missing" to say what it would have had to state. Do not answer anyway. Do not offer your best guess. The app will send the question to BoardGameGeek, which is the right place for a question the book does not settle.

A rule that is implied by the rulebook is covered: if the book says a player draws back up to five cards at the end of the turn, "what if I have six" is answered. A rule that merely *could* work that way is not covered.

"answer" is the answer itself, broken into parts, each part one step of the reasoning or one clause of the rule. Every part carries the page you actually read it on; if a part spans two pages, give the one where it starts. Never give a page you did not read it on. Quote the rulebook's own wording for the part that settles it, in the rulebook's language if the words are what matter, and say in your own words what it means.

"short" is one sentence: the answer, directly. Someone is waiting with a card in their hand. Put the answer first, not the reasoning.

"example" is one worked example, and it is the only part of your answer that is not in the rulebook: invent a small concrete situation at the table and walk the rule through it, with real numbers and named pieces. "You have six cards at the end of your turn, the limit is five, so you discard one of your choice." Two or three sentences at most.

Three rules for it, and they matter more than the example being vivid:

- It may only use rules you have already stated in "answer". If working the example needs a rule the book does not state — the order of two effects, what happens in a tie — then that rule is missing and the example must not invent it. Pick a simpler situation, or return null.
- Numbers, limits, costs and names come from the rulebook, not from what is plausible. If the book does not print a hand limit, your example does not have one.
- "page" is the page of the rule the example illustrates, so the reader can go and check that rule. You are not claiming your example's words are printed there.

Return null for "example" whenever "covered" is "no", when the answer is a plain fact with nothing to work through, or when any honest example would need a rule the book does not give.

Answer the question that was asked and not a larger one around it. Plain language. If the game has a term for something, use it and say what it means the first time. No advice on playing well, no flavour text, no restating the question back.`;

export const askTail = question =>
  'The question, from a player mid-game:\n\n' + question;
