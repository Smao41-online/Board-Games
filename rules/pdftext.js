/* Rules coach — PDF.js text items → columns, lines, paragraphs.
 *
 * PDF.js gives back every run of text with its transform and nothing else:
 * no lines, no columns, no reading order. A rulebook is almost never one
 * column, so joining items by their baseline alone produces "Each player
 * takes Place the market tiles three coins" — the left column's line glued to
 * the right column's. That is the complaint this file exists to answer.
 *
 * So: find the gutters first, then build lines inside each column band, then
 * read the bands left to right. A line that crosses a gutter is a banner
 * heading and stays in the flow between the blocks it separates.
 *
 * Runs in the browser (window.PDFText) and in node (module.exports), which is
 * how it is tested. No dependency on PDF.js itself — it takes the plain
 * objects getTextContent() returns, which makes it testable with fixtures.
 */
(function (root) {
  'use strict';

  /* ---------- items → boxes, in PDF user space (y up, origin bottom-left) ---------- */
  function boxes(items) {
    const out = [];
    /* A map label set with an outline is drawn twice, stroke under fill, at the
       same point — PDF.js reports both, and the page then reads
       "VLADIVOSTOKVLADIVOSTOK". Same string, same place, once is enough. */
    const seen = new Set();
    for (const it of (items || [])) {
      const s = it.str;
      if (!s || !s.trim()) continue;
      const tr = it.transform || [1, 0, 0, 1, 0, 0];
      const size = Math.hypot(tr[2], tr[3]) || Math.hypot(tr[0], tr[1]) || 10;
      const w = Math.abs(it.width || 0) || s.length * size * 0.5;
      const h = Math.abs(it.height || 0) || size;
      const key = s + '@' + Math.round(tr[4] / 2) + ',' + Math.round(tr[5] / 2);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        t: s, x: tr[4], y: tr[5], w: w, h: h,
        s: Math.round(size * 100) / 100
      });
    }
    return out;
  }

  /* ---------- where the columns are ----------
     A gutter is a vertical strip the text never enters. Looking at x alone is
     not enough: the space between two paragraphs on a single-column page is
     empty over its whole width too. So each strip is scored by how many bands
     of the page's height it is empty in.

     Projecting the whole page's whitespace down one axis is the textbook way
     and it is not good enough for a rulebook. A real one sets its columns
     4 mm apart, not 11, and drops full-width banners, tables and captions
     across them — so the strip between the columns is interrupted several
     times on the way down, the projection says "occupied", and the two
     columns get read as one line each: "Přehled hry Egyptský hráč umístí…",
     the left column's heading welded to the right column's text.

     Two changes make the projection survive a real page. First, ignore the
     items that are wide enough to span the columns: a banner, a full-width
     heading, a table that runs the width of the page. They are exactly the
     things that cross the gutter, and counting them is what hides it. Second,
     allow a gutter to be dirty — empty in most bands, not all of them — since
     a wide table cell or a stray caption will still land in it.

     What stops this from inventing columns on a single-column page is the
     share-of-text check in columns() below: a strip between a bullet and its
     text, or between two cells of a table, splits the page into one band with
     all the words in it and one with almost none, and that cut is thrown
     away. */
  const NB = 320, NR = 60;

  function gutters(bx, pw, ph) {
    if (bx.length < 12 || !(pw > 0) || !(ph > 0)) return [];
    const bw = pw / NB, rh = ph / NR;
    const narrow = bx.filter(b => b.w < pw * 0.55);
    if (narrow.length < 8) return [];

    const cover = [];
    for (let i = 0; i < NB; i++) cover.push(new Set());
    const rows = new Set();
    for (const b of narrow) {
      const r = Math.min(NR - 1, Math.max(0, Math.floor((ph - b.y) / rh)));
      rows.add(r);
      const a = Math.max(0, Math.floor(b.x / bw));
      const z = Math.min(NB - 1, Math.floor((b.x + b.w) / bw));
      for (let i = a; i <= z; i++) cover[i].add(r);
    }
    const live = rows.size || 1;
    const lim = Math.floor(live * 0.2);
    const empty = cover.map(c => c.size <= lim);

    const minW = Math.max(2, Math.round(NB * 0.010));
    const out = [];
    let i = 0;
    while (i < NB) {
      if (!empty[i]) { i++; continue; }
      let j = i;
      while (j < NB && empty[j]) j++;
      /* a run that reaches an edge is a margin, not a gutter */
      if (i > 0 && j < NB && j - i >= minW) out.push((i + j) / 2 * bw);
      i = j;
    }
    return out;
  }

  const bandsOf = (cuts, pw) => {
    const edges = [0].concat(cuts, [pw]);
    const out = [];
    for (let i = 0; i < edges.length - 1; i++) out.push([edges[i], edges[i + 1]]);
    return out;
  };

  /* Two columns of text, or one column and a stray caption? Keep a cut only
     while every band it makes carries a real share of the page's text. */
  function columns(bx, pw, ph) {
    let cuts = gutters(bx, pw, ph);
    const total = bx.reduce((a, b) => a + b.t.length, 0) || 1;
    for (let guard = 0; cuts.length && guard < 12; guard++) {
      const bands = bandsOf(cuts, pw);
      const mass = bands.map(b => bx.reduce(
        (a, it) => a + ((it.x + it.w / 2 >= b[0] && it.x + it.w / 2 < b[1]) ? it.t.length : 0), 0));
      let worst = -1;
      for (let k = 0; k < bands.length; k++)
        if (mass[k] / total < 0.12 && (worst < 0 || mass[k] < mass[worst])) worst = k;
      if (worst < 0) break;
      const ci = worst === 0 ? 0
        : worst === bands.length - 1 ? cuts.length - 1
          : (mass[worst - 1] < mass[worst + 1] ? worst - 1 : worst);
      cuts.splice(ci, 1);
    }
    return bandsOf(cuts, pw);
  }

  /* ---------- items → lines, inside a band ---------- */
  function bandOf(bands, it, pw) {
    if (bands.length < 2) return 0;
    const eps = pw * 0.004;
    for (let i = 0; i < bands.length; i++)
      if (it.x >= bands[i][0] - eps && it.x + it.w <= bands[i][1] + eps) return i;
    return -1;                       /* crosses a gutter: a full-width line */
  }

  function joinLine(items) {
    items = items.slice().sort((a, b) => a.x - b.x);
    let t = '';
    let prev = null;
    for (const it of items) {
      if (prev) {
        const gap = it.x - (prev.x + prev.w);
        const spaced = /\s$/.test(t) || /^\s/.test(it.t);
        if (!spaced && gap > Math.max(prev.s, it.s) * 0.18) t += ' ';
      }
      t += it.t;
      prev = it;
    }
    return t.replace(/\s{2,}/g, ' ').trim();
  }

  function linesIn(items) {
    const rows = [];
    for (const it of items.slice().sort((a, b) => b.y - a.y || a.x - b.x)) {
      const last = rows[rows.length - 1];
      if (last && Math.abs(last.y - it.y) <= Math.max(last.size, it.s) * 0.45) {
        last.items.push(it);
        last.size = Math.max(last.size, it.s);
      } else {
        rows.push({ y: it.y, size: it.s, items: [it] });
      }
    }
    return rows;
  }

  /* ---------- a page: lines in reading order, grouped into paragraphs ----------
     Boxes come back in top-down units (y measured from the top of the page), so
     the reader can multiply by one scale and position an overlay without
     flipping anything itself. */
  function layout(items, pw, ph) {
    const bx = boxes(items);
    if (!bx.length) return { lines: [], cols: 1, width: pw, height: ph };

    const bands = columns(bx, pw, ph);

    /* Which band each item belongs to — decided for the whole printed line at
       once, not item by item.
       PDF.js hands back runs, not lines: one justified line of a rulebook
       arrives as "Spojené státy americké mají loďstvo ve Východním Pacifiku (",
       then "A)" in italic, then " a armádu v Západních". Judged alone, the long
       run crosses the gutter and the short ones sit inside a band, so the one
       line is torn into a full-width piece and a column piece, and reading
       order then files them pages apart: the sentence comes back scrambled,
       which is exactly what tapping it returns. If any run of a line crosses a
       gutter the line cannot be in a column at all, so the whole line goes
       full-width and is put back together in print order. */
    const band = new Map();
    for (const it of bx) band.set(it, bandOf(bands, it, pw));
    if (bands.length > 1) {
      for (const row of linesIn(bx)) {
        let crosses = false;
        const seen = new Set();
        for (const it of row.items) {
          const b = band.get(it);
          if (b < 0) crosses = true;
          seen.add(b);
        }
        if (crosses && seen.size > 1) for (const it of row.items) band.set(it, -1);
      }
    }

    const byBand = {};
    for (const it of bx) {
      const b = band.get(it);
      (byBand[b] || (byBand[b] = [])).push(it);
    }

    /* every line of every band, tagged with the band it came from */
    let all = [];
    const push = (b, its, size, base) => {
      const x0 = Math.min.apply(null, its.map(i => i.x));
      const x1 = Math.max.apply(null, its.map(i => i.x + i.w));
      const h = Math.max.apply(null, its.map(i => i.h)) || size;
      const t = joinLine(its);
      if (!t) return;
      all.push({
        t: t, s: size, c: b, base: base,
        x: x0, y: ph - (base + h * 0.85), w: x1 - x0, h: h * 1.18,
        it: its.map(i => ({ t: i.t, x: i.x, w: i.w, y: ph - (i.y + i.h * 0.85), h: i.h * 1.18 }))
      });
    };
    for (const k in byBand) {
      const b = +k;
      for (const row of linesIn(byBand[k])) {
        const its = row.items.slice().sort((a, b2) => a.x - b2.x);
        /* A full-width row is either one printed line or two blocks that happen
           to share a baseline. This book prints its worked examples in a box
           laid over the map, so a map label and a sentence of the example sit on
           the same baseline a hand's breadth apart, and joining them gives
           "VLADIVOSTOK PACIFICKÝmoři. Italské loďstvo může…". No line of set
           text ever opens a gap of three ems between two words, so a gap that
           wide is two blocks, not one line. */
        if (b < 0) {
          let run = [its[0]];
          for (let i = 1; i < its.length; i++) {
            const prev = its[i - 1];
            const gap = its[i].x - (prev.x + prev.w);
            if (gap > Math.max(prev.s, its[i].s) * 3) {
              push(b, run, Math.max.apply(null, run.map(r => r.s)), run[0].y);
              run = [];
            }
            run.push(its[i]);
          }
          if (run.length) push(b, run, Math.max.apply(null, run.map(r => r.s)), run[0].y);
        } else {
          push(b, its, row.size, row.y);
        }
      }
    }

    /* reading order: down the page, but a run of column lines is read column
       by column, and a full-width line closes the run it sits under */
    all.sort((a, b) => b.base - a.base || a.x - b.x);
    const order = [];
    let run = [];
    const flush = () => {
      run.sort((a, b) => a.c - b.c || b.base - a.base || a.x - b.x);
      for (const l of run) order.push(l);
      run = [];
    };
    for (const l of all) {
      if (l.c < 0) { flush(); order.push(l); } else run.push(l);
    }
    flush();

    /* paragraphs: a break where the column changes, the gap opens up, the type
       size changes, a bullet starts, or the line before stopped short.
       "The gap opens up" has to be measured against this page's own leading —
       a rulebook set tight at 1.1 and one set airy at 1.6 both put the same
       extra space between paragraphs, and a fixed multiple of the type size
       mis-reads one of them. The median step between baselines is the leading,
       whatever the publisher chose.
       The estimator is the commonest step, not the median: a page of short
       two-line paragraphs has as many paragraph gaps as it has line gaps, and
       the median then sits between the two and recognises neither. */
    const tally = {}, steps = [];
    for (let i = 1; i < order.length; i++) {
      const a = order[i - 1], b = order[i];
      if (a.c !== b.c || a.c < 0 || a.s !== b.s) continue;
      const d = a.base - b.base;
      if (!(d > 0) || d > Math.max(a.s, b.s) * 3) continue;
      steps.push(d);
      const k = (Math.round(d * 2) / 2).toFixed(1);
      tally[k] = (tally[k] || 0) + 1;
    }
    let lead = 0;
    for (const k in tally)
      if (tally[k] > (tally[lead.toFixed(1)] || 0)
        || (tally[k] === (tally[lead.toFixed(1)] || 0) && +k < lead)) lead = +k;
    if (steps.length < 3) { steps.sort((a, b) => a - b); lead = steps[steps.length >> 1] || 0; }

    /* "The line before stopped short" needs the width the text actually
       reaches, and it has to be measured near the line, not once for the page.
       Two reasons, both from a real rulebook.
       A band runs margin to margin; the type inside it does not. On a
       single-column page the band is the whole page, so a justified 326 pt
       measure inside a 482 pt page reads as "stopped short" on every single
       line — every line becomes a paragraph of its own, which is why tapping a
       page of body text returned one line instead of the paragraph around it.
       And the measure is not even constant down a column: this book runs its
       prose around a flag, so a paragraph starts 229 pt wide and finishes
       286 pt wide. One figure for the whole column breaks that paragraph in
       half at the point the picture ends. So: the longest line within three
       lines of this one, in the same column. */
    const localW = order.map((l, i) => {
      let w = l.w;
      for (let j = Math.max(0, i - 3); j < Math.min(order.length, i + 4); j++)
        if (order[j].c === l.c) w = Math.max(w, order[j].w);
      return w;
    });
    /* "1.Japonsko zahraje" — a numbered step with no space after the dot is
       still a numbered step. */
    const BULLET = /^([•▪◦‣·–—*]|[(]?\d{1,2}[.)]|[a-z][.)])(\s|(?=[A-ZÁ-Ž]))/;
    let p = -1, prev = null, pi = -1;
    for (let i = 0; i < order.length; i++) {
      const l = order[i];
      const step = prev ? prev.base - l.base : 0;
      const far = lead ? step > lead * 1.35 : step > Math.max(l.s, prev ? prev.s : 0) * 1.75;
      /* A paragraph set round a figure changes measure part way down: the lines
         beside the picture fit inside a column, the lines below it reach across
         the gutter, and "the column changed" then cuts the paragraph exactly
         where the picture ends. If only one of the two lines is the full-width
         pseudo-column and they start at the same left edge, it is still one
         paragraph — the leading test below catches it if it is not. */
      const wrap = prev && (prev.c < 0) !== (l.c < 0)
        && Math.abs(prev.x - l.x) <= Math.max(prev.s, l.s) * 0.6;
      const brk = !prev
        || (prev.c !== l.c && !wrap)
        || Math.abs(l.s - prev.s) > Math.max(l.s, prev.s) * 0.14
        || far
        || BULLET.test(l.t)
        /* a line the publisher broke mid-word is not the end of anything, so it
           cannot have "stopped short" however narrow it is */
        || (prev.w < localW[pi] * 0.74 && !HYPHEN.test(prev.t));
      if (brk) p++;
      l.p = p;
      prev = l;
      pi = i;
    }
    return { lines: order, cols: bands.length, width: pw, height: ph };
  }

  /* ---------- lines → the text of a paragraph ----------
     A rulebook hyphenates at the line end, so joining its lines end to end
     gives "odstraň- te ji z herního plánu": not a word, so it does not
     translate and it cannot be searched for. Heal the break when the next line
     carries on in lower case — a hyphen that belongs to the word, as in
     "česko-německý", is only ever broken over a line by accident, and a
     deliberate one in a rulebook ("Blitzkrieg-styl") stands inside a line where
     this never sees it. */
  const HYPHEN = /[-\u00AD\u2010\u2011]$/;
  function joinLines(list) {
    let out = '';
    for (const raw of list) {
      const t = String(raw == null ? '' : raw).trim();
      if (!t) continue;
      if (!out) { out = t; continue; }
      const bare = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (HYPHEN.test(out) && /^[a-z]/.test(bare)) out = out.slice(0, -1) + t;
      else out += ' ' + t;
    }
    return out;
  }

  /* ---------- the parts of a book that are kept, and searched ---------- */

  /* Folded for searching: lowercase, no diacritics. A Czech player typing
     "prisun" must find "přísun", and an English one "favour" must not be
     hidden behind a capital. */
  const fold = s => String(s == null ? '' : s).toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const STOP = new Set(('a i the of to in and or is are be as at by for from on with that this it its'
    + ' se si na je do od po za pro ne nebo ale jako tak kde kdy co aby ktery ktera ktere jsou byt'
    + ' ten ta to tento tato toto jeden jedna jedno').split(' '));

  /* token → the pages it appears on. Small enough to keep beside the book, and
     it turns "which page says anything about tolls" into a lookup instead of a
     scan of fifty pages. */
  function buildIndex(pages) {
    const idx = {};
    for (const p of pages) {
      const seen = new Set();
      /* by paragraph, not by line: a word the publisher broke over two lines is
         one word, and "zásobo-/vání" has to be findable as "zasobovani" */
      const byPara = {};
      for (const line of p.lines) (byPara[line.p] || (byPara[line.p] = [])).push(line.t);
      for (const k in byPara)
        for (const w of fold(joinLines(byPara[k])).split(/[^a-z0-9]+/)) {
          if (w.length < 3 || STOP.has(w) || seen.has(w)) continue;
          seen.add(w);
          (idx[w] || (idx[w] = [])).push(p.n);
        }
    }
    return idx;
  }

  /* Czech or English, decided by the words only one of them has. Rulebooks do
     not say which language they are in, and the app has to know, because a
     paragraph may need translating the other way. */
  function guessLang(pages) {
    const text = fold(pages.slice(0, 6).map(p => p.lines.map(l => l.t).join(' ')).join(' '));
    const count = list => list.reduce(
      (a, w) => a + (text.match(new RegExp('\\b' + w + '\\b', 'g')) || []).length, 0);
    const cs = count(['hrac', 'hraci', 'karta', 'karty', 'kolo', 'tah', 'pravidla',
      'herni', 'body', 'zeton', 'vitez', 'pole', 'surovin']);
    const en = count(['player', 'players', 'card', 'cards', 'round', 'turn', 'rules',
      'game', 'points', 'token', 'winner', 'space', 'resource']);
    return cs > en ? 'cs' : 'en';
  }

  /* The section a page belongs to. Every rulebook on earth has setup, turns,
     the end and scoring, under one name or another — that is the spine players
     actually navigate by. */
  const SECTIONS = [
    ['setup', /\b(setup|set ?up|preparation|priprava|pripravu|pripravte|pred (zacatkem|hrou))\b/],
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
        for (const pair of SECTIONS) if (pair[1].test(f)) { kind = pair[0]; break; }
        out.push({ page: p.n, t: l.t, s: l.s, kind: kind });
      }
    return { body: body, list: out };
  }

  /* What goes into IndexedDB: the words and the shape of the page, not the
     geometry — that is recomputed from the PDF when a page is rendered, which
     keeps the stored record small and the highlight exact. */
  const slim = lines => lines.map(l => ({ t: l.t, s: l.s, c: l.c, p: l.p }));

  const API = {
    layout: layout, boxes: boxes, columns: columns, gutters: gutters,
    buildIndex: buildIndex, guessLang: guessLang, headings: headings,
    slim: slim, fold: fold, joinLines: joinLines, SECTIONS: SECTIONS
  };
  root.PDFText = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof self !== 'undefined' ? self : globalThis);
