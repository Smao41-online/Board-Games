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

export const user = (title, book) =>
  'Rulebook' + (title ? ' — ' + title : '') + '\n\n' + book +
  '\n\nTeach me this game.';
