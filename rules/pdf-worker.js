/* Rules coach — reading a rulebook, off the main thread.
 *
 * A 60-page rulebook takes seconds to parse and the screen has to stay alive,
 * so the reader runs here. It sends back the pages, a word index for searching,
 * and a guess at the language — never the PDF itself, which stays wherever the
 * phone got it from.
 *
 * In:  {type:'read', id, buf}            (buf is transferred, not copied)
 * Out: {type:'progress', id, page, of} | {type:'book', id, book} | {type:'error', id, message}
 */

importScripts('./pdf.js');

/* Folded for searching: lowercase, no diacritics. A Czech player typing
   "prisun" must find "přísun", and an English one "favour" must not be hidden
   by a capital. */
const fold = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const STOP = new Set(('a i the of to in and or is are be as at by for from on with that this it its'
  + ' se si na je do od po za pro ne nebo ale jako tak kde kdy co aby ktery ktera ktere jsou byt'
  + ' ten ta to tento tato toto jeden jedna jedno').split(' '));

/* token → the pages it appears on. Small enough to keep beside the book, and
   it turns "which page says anything about tolls" into a lookup instead of a
   scan of fifty pages. */
function indexOf_(pages) {
  const idx = {};
  for (const p of pages) {
    const seen = new Set();
    for (const line of p.lines)
      for (const w of fold(line.t).split(/[^a-z0-9]+/)) {
        if (w.length < 3 || STOP.has(w) || seen.has(w)) continue;
        seen.add(w);
        (idx[w] || (idx[w] = [])).push(p.n);
      }
  }
  return idx;
}

/* Czech or English, decided by the words that only one of them has. Rulebooks
   do not say which language they are in, and the app has to know, because the
   answer may need translating the other way. */
function guessLang(pages) {
  const text = fold(pages.slice(0, 6).map(p => p.lines.map(l => l.t).join(' ')).join(' '));
  let cs = 0, en = 0;
  for (const w of ['hrac', 'hraci', 'karta', 'karty', 'kolo', 'tah', 'pravidla', 'herni', 'body', 'zeton', 'vitez'])
    cs += (text.match(new RegExp('\\b' + w + '\\b', 'g')) || []).length;
  for (const w of ['player', 'players', 'card', 'cards', 'round', 'turn', 'rules', 'game', 'points', 'token', 'winner'])
    en += (text.match(new RegExp('\\b' + w + '\\b', 'g')) || []).length;
  return cs > en ? 'cs' : 'en';
}

/* The section a page belongs to. Every rulebook on earth has setup, turns, the
   end and scoring, under one name or another — that is the spine players
   actually navigate by. */
const SECTIONS = [
  ['setup', /\b(setup|set ?up|preparation|priprava|pripravte|pred (zacatkem|hrou))\b/],
  ['turn', /\b(turn|turns|player turn|round|sequence of play|tah|tahu|prubeh (tahu|hry)|kolo|na tahu)\b/],
  ['actions', /\b(actions?|akce|akci|moznosti)\b/],
  ['end', /\b(end of (the )?game|game end|konec hry|ukonceni)\b/],
  ['scoring', /\b(scoring|score|victory points?|bodovani|body|vyhodnoceni|vitezstvi)\b/],
  ['components', /\b(components?|contents|komponenty|obsah (hry|krabice)|herni material)\b/],
  ['overview', /\b(overview|introduction|object of the game|prehled|cil hry|uvod)\b/]
];

/* A heading is set bigger than the body. Take the commonest size as the body
   and treat anything clearly above it as a heading — which works whatever the
   publisher chose, without a list of font names. */
function headings(pages) {
  const count = {};
  for (const p of pages) for (const l of p.lines) count[l.s] = (count[l.s] || 0) + l.t.length;
  const body = +Object.keys(count).sort((a, b) => count[b] - count[a])[0] || 0;
  const out = [];
  for (const p of pages)
    for (const l of p.lines) {
      if (!(l.s >= body * 1.18) || l.t.length > 90) continue;
      const f = fold(l.t);
      let kind = '';
      for (const [name, re] of SECTIONS) if (re.test(f)) { kind = name; break; }
      out.push({ page: p.n, t: l.t, s: l.s, kind: kind });
    }
  return { body: body, list: out };
}

onmessage = async e => {
  const m = e.data || {};
  if (m.type !== 'read') return;
  try {
    const pages = await pdfPages(m.buf, (page, of) =>
      postMessage({ type: 'progress', id: m.id, page: page, of: of }));
    const words = pages.reduce((a, p) => a + p.lines.reduce((b, l) => b + l.t.split(' ').length, 0), 0);
    if (!words) throw new Error('no-text');
    const h = headings(pages);
    postMessage({
      type: 'book', id: m.id, book: {
        pages: pages,
        words: words,
        lang: guessLang(pages),
        index: indexOf_(pages),
        headings: h.list,
        bodySize: h.body
      }
    });
  } catch (err) {
    postMessage({ type: 'error', id: m.id, message: String(err && err.message || err) });
  }
};
