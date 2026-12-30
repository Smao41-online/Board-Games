/* Rules coach — PDF to text, page by page, with no library.
 *
 * Grown from the galaxy's invoice reader, which only had to find lines of text
 * anywhere in a file. A rulebook needs more than that: an answer is worth
 * little without "page 7", so this walks the real page tree and keeps each
 * page's text separate, with that page's own fonts.
 *
 * Two things the invoice version could not do and a rulebook demands:
 *
 *   · object streams. A PDF from 1.5 onward may pack most of its objects —
 *     the page tree included — inside compressed /ObjStm streams, which a
 *     regex scan of the raw file simply cannot see. Publishers' rulebooks come
 *     out of InDesign, which does exactly that, so without this a rulebook
 *     reads as zero pages.
 *   · per-page fonts. Taking every /Font in the file by name mis-maps text
 *     the moment two pages use the same name for different fonts, which in a
 *     60-page rulebook is every time.
 *
 * A scan has no text layer at all. `pages` comes back empty and the caller has
 * to say so, not pretend.
 */

const WINANSI = { 128:'€',130:'‚',131:'ƒ',132:'„',133:'…',134:'†',135:'‡',136:'ˆ',137:'‰',
  138:'Š',139:'‹',140:'Œ',142:'Ž',145:'‘',146:'’',147:'“',148:'”',149:'•',150:'–',151:'—',
  152:'˜',153:'™',154:'š',155:'›',156:'œ',158:'ž',159:'Ÿ',160:' ' };

const L1 = b => { let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return s; };

async function inflate(bytes) {
  for (const fmt of ['deflate', 'deflate-raw']) {
    try {
      const ds = new DecompressionStream(fmt);
      const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
      if (buf.byteLength) return new Uint8Array(buf);
    } catch (e) {}
  }
  return null;
}

/* ---------- objects ---------- */

function scanObjects(bytes) {
  const s = L1(bytes), objs = new Map(), re = /(\d+)\s+\d+\s+obj\b/g;
  let m;
  while ((m = re.exec(s))) {
    const num = +m[1], start = m.index + m[0].length;
    const end = s.indexOf('endobj', start);
    if (end < 0) continue;
    const body = s.slice(start, end), si = body.indexOf('stream');
    if (si < 0) { objs.set(num, { dict: body, stream: null }); continue; }
    let p = start + si + 6;
    if (s[p] === '\r') p++;
    if (s[p] === '\n') p++;
    /* /Length is the byte count and it is the only safe answer: compressed
       data can legitimately end in 0x0A, and trimming "trailing newlines" off
       it silently truncates the stream — which inflate then reports as an
       unexpected end of file, and the page comes back empty. Only fall back to
       hunting for `endstream` when the length is an indirect reference.

       The \b is load-bearing. Without it the lookahead is defeated by the
       engine's own backtracking: on `/Length 42 0 R` it gives up the `2`,
       finds no `\s+` ahead of `2 0 R`, and so matches a direct length of
       `4` — slicing the stream down to four bytes. A rulebook from pdfTeX,
       which writes its lengths as indirect references, then reads as nothing
       but blank pages. `\b` makes the match fail cleanly so the fallback runs. */
    const dict = body.slice(0, si);
    const len = /\/Length\s+(\d+)\b(?!\s+\d+\s+R)/.exec(dict);
    let stop;
    if (len && p + +len[1] <= bytes.length) {
      stop = p + +len[1];
    } else {
      let e = s.indexOf('endstream', p);
      if (e < 0) e = end;
      stop = e;
      if (stop > p && s[stop - 1] === '\n') stop--;   // at most one EOL, not a run
      if (stop > p && s[stop - 1] === '\r') stop--;
    }
    objs.set(num, { dict: dict, stream: bytes.slice(p, stop) });
  }
  return objs;
}

async function rawStream(objs, num) {
  const o = objs.get(num);
  if (!o || !o.stream) return null;
  if (/\/FlateDecode/.test(o.dict)) return await inflate(o.stream);
  if (/\/Filter/.test(o.dict)) return null;          // LZW, JBIG2, … not text
  return o.stream;
}

/* Unpack every /ObjStm into the same map, so the rest of the reader need not
   know the difference. The stream starts with N pairs of "objnum offset",
   and /First says where the bodies begin. */
async function expandObjectStreams(objs) {
  for (const [num, o] of [...objs]) {
    if (!o.stream || !/\/Type\s*\/ObjStm/.test(o.dict)) continue;
    const data = await rawStream(objs, num);
    if (!data) continue;
    const text = L1(data);
    const n = +(/\/N\s+(\d+)/.exec(o.dict) || [])[1];
    const first = +(/\/First\s+(\d+)/.exec(o.dict) || [])[1];
    if (!n || !first) continue;
    const head = text.slice(0, first).trim().split(/\s+/).map(Number);
    for (let i = 0; i < n; i++) {
      const num = head[i * 2], at = head[i * 2 + 1];
      if (!Number.isFinite(num) || !Number.isFinite(at) || objs.has(num)) continue;
      const to = i + 1 < n ? first + head[i * 2 + 3] : text.length;
      objs.set(num, { dict: text.slice(first + at, to), stream: null });
    }
  }
  return objs;
}

/* A nested dictionary cannot be taken with a non-greedy regex: a page's
   /Resources holds /ExtGState << … >> before /Font, and the first >> ends the
   wrong one. Count the braces instead. */
function dictAfter(src, key) {
  const i = src.indexOf('/' + key);
  if (i < 0) return '';
  const j = src.indexOf('<<', i);
  if (j < 0 || j > i + key.length + 24) return '';        // a reference, not a dictionary
  let depth = 0;
  for (let k = j; k < src.length - 1; k++) {
    if (src[k] === '<' && src[k + 1] === '<') { depth++; k++; continue; }
    if (src[k] === '>' && src[k + 1] === '>') {
      depth--; k++;
      if (!depth) return src.slice(j + 2, k - 1);
    }
  }
  return '';
}

const refIn = (dict, key) => {
  const m = new RegExp('\\/' + key + '\\s+(\\d+)\\s+\\d+\\s+R').exec(dict);
  return m ? +m[1] : 0;
};

/* ---------- the page tree ---------- */

function pageList(objs) {
  // the catalog may be named in a trailer or be the only /Type /Catalog object
  let rootNum = 0;
  for (const [num, o] of objs) {
    if (/\/Type\s*\/Catalog/.test(o.dict)) { rootNum = num; break; }
  }
  let pagesNum = rootNum ? refIn(objs.get(rootNum).dict, 'Pages') : 0;
  if (!pagesNum) for (const [num, o] of objs)
    if (/\/Type\s*\/Pages/.test(o.dict) && !/\/Parent/.test(o.dict)) { pagesNum = num; break; }

  const pages = [], seen = new Set();
  const walk = (num, inherited) => {
    if (!num || seen.has(num) || pages.length > 2000) return;
    seen.add(num);
    const o = objs.get(num);
    if (!o) return;
    const own = {
      res: refIn(o.dict, 'Resources') || inherited.res,
      resInline: dictAfter(o.dict, 'Resources') || inherited.resInline
    };
    if (/\/Type\s*\/Page\b/.test(o.dict) && !/\/Type\s*\/Pages/.test(o.dict)) {
      pages.push({ num: num, dict: o.dict, res: own.res, resInline: own.resInline });
      return;
    }
    const kids = /\/Kids\s*\[([\s\S]*?)\]/.exec(o.dict);
    if (!kids) return;
    const re = /(\d+)\s+\d+\s+R/g;
    let k;
    while ((k = re.exec(kids[1]))) walk(+k[1], own);
  };
  walk(pagesNum, { res: 0, resInline: '' });

  // no tree (a damaged or unusual file): fall back to every /Type /Page
  if (!pages.length) for (const [num, o] of objs)
    if (/\/Type\s*\/Page\b/.test(o.dict) && !/\/Type\s*\/Pages/.test(o.dict))
      pages.push({ num: num, dict: o.dict, res: refIn(o.dict, 'Resources'), resInline: '' });
  return pages;
}

/* ---------- fonts ---------- */

function cmap(txt) {
  const map = new Map();
  const hex = h => { let s = ''; for (let i = 0; i < h.length; i += 4) s += String.fromCharCode(parseInt(h.substr(i, 4), 16)); return s; };
  let m;
  const bfc = /beginbfchar([\s\S]*?)endbfchar/g;
  while ((m = bfc.exec(txt))) {
    const pr = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]*)>/g;
    let p;
    while ((p = pr.exec(m[1]))) map.set(parseInt(p[1], 16), hex(p[2]));
  }
  const bfr = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = bfr.exec(txt))) {
    const row = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]*)>|\[([\s\S]*?)\])/g;
    let r;
    while ((r = row.exec(m[1]))) {
      const lo = parseInt(r[1], 16), hi = parseInt(r[2], 16);
      if (r[3] != null) {
        const base = parseInt(r[3], 16);
        for (let c = lo; c <= hi && c - lo < 65536; c++) map.set(c, String.fromCharCode(base + (c - lo)));
      } else if (r[4] != null) {
        (r[4].match(/<([0-9A-Fa-f]*)>/g) || []).forEach((it, k) => map.set(lo + k, hex(it.slice(1, -1))));
      }
    }
  }
  return map;
}

async function fontsFor(objs, page, cache) {
  const dict = page.res ? (objs.get(page.res) || {}).dict || '' : page.resInline || '';
  const fd = dictAfter(dict, 'Font');
  const out = {};
  if (!fd) return out;
  const re = /\/([A-Za-z0-9#.+-]+)\s+(\d+)\s+\d+\s+R/g;
  let r;
  while ((r = re.exec(fd))) {
    const name = r[1], num = +r[2];
    if (cache.has(num)) { out[name] = cache.get(num); continue; }
    const fo = objs.get(num);
    if (!fo) continue;
    const font = { two: /\/Type0|\/Identity-H|CIDFontType/.test(fo.dict), map: null };
    const tu = refIn(fo.dict, 'ToUnicode');
    if (tu) {
      const t = await rawStream(objs, tu);
      if (t) font.map = cmap(L1(t));
    }
    cache.set(num, font);
    out[name] = font;
  }
  return out;
}

/* ---------- text ---------- */

function literal(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (c !== '\\') { out.push(c.charCodeAt(0)); continue; }
    const n = str[++i];
    if (n === 'n') out.push(10);
    else if (n === 'r') out.push(13);
    else if (n === 't') out.push(9);
    else if (n === 'b') out.push(8);
    else if (n === 'f') out.push(12);
    else if (n >= '0' && n <= '7') {
      let o = n;
      while (o.length < 3 && str[i + 1] >= '0' && str[i + 1] <= '7') o += str[++i];
      out.push(parseInt(o, 8));
    } else if (n !== '\n') out.push(n.charCodeAt(0));
  }
  return out;
}

const hexBytes = h => {
  const c = h.replace(/[^0-9A-Fa-f]/g, ''), out = [];
  for (let i = 0; i < c.length; i += 2) out.push(parseInt((c.substr(i, 2) + '0').slice(0, 2), 16));
  return out;
};

function decode(bytes, font) {
  const map = font && font.map;
  let s = '';
  if (font && font.two) {
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      const code = (bytes[i] << 8) | bytes[i + 1];
      s += map && map.has(code) ? map.get(code) : '';
    }
    return s;
  }
  for (const b of bytes) {
    if (map && map.has(b)) { s += map.get(b); continue; }
    s += WINANSI[b] !== undefined ? WINANSI[b] : String.fromCharCode(b);
  }
  return s;
}

function linesOf(content, fonts) {
  const lines = [];
  let cur = '', curY = null, font = null, lastX = null, size = 0, curSize = 0;
  const flush = () => {
    const t = cur.replace(/\s+/g, ' ').trim();
    if (t) lines.push({ t: t, s: Math.round(curSize * 10) / 10 });
    cur = '';
  };
  const re = /\/([A-Za-z0-9#.+-]+)\s+([\d.]+)\s+Tf|\[((?:[^\[\]\\]|\\.)*)\]\s*TJ|\(((?:[^()\\]|\\.)*)\)\s*(Tj|')|<([0-9A-Fa-f\s]*)>\s*Tj|([-\d.]+)\s+([-\d.]+)\s+(?:Td|TD)|([-\d.]+\s+){4}([-\d.]+)\s+([-\d.]+)\s+Tm|(T\*)|(BT|ET)/g;
  let m;
  while ((m = re.exec(content))) {
    if (m[1] !== undefined) { font = fonts[m[1]] || null; size = +m[2] || 0; if (!cur) curSize = size; continue; }
    if (m[3] !== undefined) {
      if (!cur) curSize = size;
      const parts = m[3].match(/\((?:[^()\\]|\\.)*\)|<[0-9A-Fa-f\s]*>|-?[\d.]+/g) || [];
      for (const p of parts) {
        if (p[0] === '(') cur += decode(literal(p.slice(1, -1)), font);
        else if (p[0] === '<') cur += decode(hexBytes(p.slice(1, -1)), font);
        else if (+p < -120) { if (cur && !/\s$/.test(cur)) cur += ' '; }
      }
      continue;
    }
    if (m[4] !== undefined) { if (!cur) curSize = size; cur += decode(literal(m[4]), font); if (m[5] === "'") flush(); continue; }
    if (m[6] !== undefined) { if (!cur) curSize = size; cur += decode(hexBytes(m[6]), font); continue; }
    if (m[7] !== undefined) { const y = +m[8]; if (curY !== null && Math.abs(y) > 0.5) flush(); curY = y; continue; }
    if (m[10] !== undefined) {
      const x = +m[10], y = +m[11];
      if (curY !== null && Math.abs(y - curY) > 1.2) flush();
      else if (lastX !== null && x - lastX > 18 && cur && !/\s$/.test(cur)) cur += '  ';
      curY = y; lastX = x; continue;
    }
    if (m[12] !== undefined) { flush(); continue; }
    if (m[13] === 'ET') flush();
  }
  flush();
  return lines;
}

/* ---------- the way in ---------- */

async function pdfPages(buf, onProgress) {
  const bytes = new Uint8Array(buf);
  if (L1(bytes.slice(0, 5)) !== '%PDF-') throw new Error('not-a-pdf');
  const objs = await expandObjectStreams(scanObjects(bytes));
  const list = pageList(objs);
  const cache = new Map(), pages = [];
  for (let i = 0; i < list.length; i++) {
    const page = list[i];
    const fonts = await fontsFor(objs, page, cache);
    let content = '';
    const one = refIn(page.dict, 'Contents');
    if (one) {
      const d = await rawStream(objs, one);
      if (d) content = L1(d);
    } else {
      const arr = /\/Contents\s*\[([\s\S]*?)\]/.exec(page.dict);
      if (arr) {
        const re = /(\d+)\s+\d+\s+R/g;
        let r;
        while ((r = re.exec(arr[1]))) {
          const d = await rawStream(objs, +r[1]);
          if (d) content += L1(d) + '\n';
        }
      }
    }
    pages.push({ n: i + 1, lines: content ? linesOf(content, fonts) : [] });
    if (onProgress && (i % 4 === 0 || i === list.length - 1)) onProgress(i + 1, list.length);
  }
  return pages;
}

if (typeof module === 'object' && module.exports) module.exports = { pdfPages, pageList, scanObjects, expandObjectStreams };
