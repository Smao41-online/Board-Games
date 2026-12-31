/* Rules coach — the awkward cases. */
const { chromium, devices } = require('playwright');
const path = require('path');
const PDFS = process.env.RC_PDFS || path.join(__dirname, 'pdfs');
const SHOT = process.env.RC_SHOTS || path.join(__dirname, 'shots');
const URL = (process.env.RC_URL || 'http://localhost:8755') + '/rules/index.html';
/* The phone this is actually used on. The SE 1st gen was the target until
   its owner moved to an iPhone 16 on a current iOS. */
const DEV = process.env.RC_DEVICE || 'iPhone 16';
require('fs').mkdirSync(SHOT, { recursive: true });
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };

(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });

  /* ---------- A. a scan: pages draw, nothing is searchable, and it says so ---------- */
  {
    console.log('\n# a scanned rulebook (no text layer)');
    const ctx = await b.newContext(Object.assign({}, devices[DEV], { locale: 'cs-CZ' }));
    const pg = await ctx.newPage();
    const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(URL, { waitUntil: 'networkidle' });
    await pg.setInputFiles('#pick', path.join(PDFS, 'scan_no_text.pdf'));
    await pg.waitForSelector('#importMsg .warn', { timeout: 60000 });
    const msg = await pg.locator('#importMsg').innerText();
    console.log('   ' + msg.replace(/\n/g, ' | '));
    ok(/sken|scan/i.test(msg), 'it says the PDF is a scan');
    ok(/Kontrola sazby/.test(msg) && /Bez textové vrstvy \(strana 1\)/.test(msg),
      'the check names the page with no text layer');
    ok(!/🇬🇧|🇨🇿/.test(msg), 'and claims no language, having no text to judge by');
    await pg.locator('#libList .book .head').click();
    await pg.waitForSelector('#stage:not(.hide)', { timeout: 20000 });
    const drawn = await pg.evaluate(() => {
      const c = document.getElementById('cv');
      const g = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let dark = 0;
      for (let i = 0; i < g.length; i += 4 * 101) if (g[i] < 150) dark++;
      return { w: c.width, dark: dark };
    });
    ok(drawn.w > 200 && drawn.dark > 10, 'the scanned page is still drawn (' + drawn.dark + ' dark samples)');
    ok((await pg.locator('#ovl .pbox').count()) === 0, 'nothing to tap, because there is no text');
    ok(errs.length === 0, 'no page errors (' + errs.join('; ') + ')');
    await pg.screenshot({ path: path.join(SHOT, '5-scan.png'), fullPage: true });
    await ctx.close();
  }

  /* ---------- A2. a trimmed page: the overlay has to land on the words ----------
     A publisher sets a rulebook with bleed and trims it, so the box the page is
     drawn from does not start at (0, 0). PDF.js draws from that corner and goes
     on reporting text positions in the untrimmed space, so an overlay built
     from them sits 29 points up and to the right of the words: a search hit
     marks the wrong line and a tap lands on the wrong paragraph. Nothing a
     browser prints is trimmed, so this is the one thing only pikepdf can show.
     The test compares where the boxes are with where the ink is. */
  {
    console.log('\n# a page the publisher trimmed');
    const ctx = await b.newContext(Object.assign({}, devices[DEV], { locale: 'cs-CZ' }));
    const pg = await ctx.newPage();
    const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(URL, { waitUntil: 'networkidle' });
    await pg.setInputFiles('#pick', path.join(PDFS, 'qadesh_orezany_cz.pdf'));
    await pg.waitForFunction(() => document.querySelectorAll('#libList .book').length === 1,
      null, { timeout: 60000 });
    await pg.locator('#libList .book .head').click();
    await pg.waitForSelector('#stage:not(.hide)', { timeout: 40000 });
    /* page 2 is plain text, left aligned, with no rule or border to confuse ink
       for type */
    await pg.evaluate(() => { curPage = 2; selPara = -1; pageLines = []; paintPage(); });
    await pg.waitForFunction(() => curPage === 2 && document.querySelectorAll('#ovl .pbox').length > 0,
      null, { timeout: 60000 });
    const fit = await pg.evaluate(() => {
      const cv = document.getElementById('cv');
      const g = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let y = 0; y < cv.height; y += 2)
        for (let x = 0; x < cv.width; x += 2) {
          if (g[(y * cv.width + x) * 4] > 150) continue;       /* not ink */
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      /* canvas pixels → the page units the overlay is laid out in */
      const k = cv.width / cv.clientWidth * cssScale;
      const ink = { x: x0 / k, y: y0 / k, r: x1 / k, b: y1 / k };
      let bx = 1e9, by = 1e9, br = -1e9, bb = -1e9;
      for (const p of paras) {
        bx = Math.min(bx, p.box.x); by = Math.min(by, p.box.y);
        br = Math.max(br, p.box.x + p.box.w); bb = Math.max(bb, p.box.y + p.box.h);
      }
      return { ink, box: { x: bx, y: by, r: br, b: bb }, w: cv.width, paras: paras.length };
    });
    const d = n => Math.round(n * 10) / 10;
    console.log('   ink  ' + JSON.stringify(Object.keys(fit.ink).reduce((o, k) => (o[k] = d(fit.ink[k]), o), {})));
    console.log('   boxes ' + JSON.stringify(Object.keys(fit.box).reduce((o, k) => (o[k] = d(fit.box[k]), o), {})));
    /* the trim is 29.17 points; getting it wrong misses by that much */
    ok(Math.abs(fit.ink.x - fit.box.x) < 8,
      'the boxes start where the type starts (off by ' + d(fit.ink.x - fit.box.x) + ' pt)');
    ok(Math.abs(fit.ink.y - fit.box.y) < 10,
      'and at the top of it (off by ' + d(fit.ink.y - fit.box.y) + ' pt)');
    ok(Math.abs(fit.ink.r - fit.box.r) < 10 && Math.abs(fit.ink.b - fit.box.b) < 12,
      'and end where it ends');
    ok(errs.length === 0, 'no page errors (' + errs.join(' | ') + ')');
    /* and the check says the trim was seen, rather than leaving you to notice */
    await pg.click('nav button[data-v="vLib"]');
    const chk = await pg.locator('#importMsg').innerText();
    console.log('   ' + chk.replace(/\n/g, ' | '));
    ok(/Oříznutá sazba rozpoznána/.test(chk), 'the check says the trim was recognised');
    ok(!/⚠︎/.test(chk), 'and flags nothing else on it');
    await pg.screenshot({ path: path.join(SHOT, '8-trimmed-page.png'), fullPage: true });
    await ctx.close();
  }

  /* ---------- B. a file that is not a PDF ---------- */
  {
    console.log('\n# a file that is not a PDF');
    const ctx = await b.newContext(Object.assign({}, devices[DEV], { locale: 'cs-CZ' }));
    const pg = await ctx.newPage();
    await pg.goto(URL, { waitUntil: 'networkidle' });
    await pg.setInputFiles('#pick', path.join(PDFS, 'not_a_pdf.pdf'));
    await pg.waitForSelector('#importMsg .warn.bad', { timeout: 30000 });
    const msg = await pg.locator('#importMsg').innerText();
    console.log('   ' + msg.replace(/\n/g, ' | '));
    ok(/není PDF|not a PDF/i.test(msg), 'it says so plainly');
    ok((await pg.locator('#libList .book').count()) === 0, 'nothing lands on the shelf');
    await ctx.close();
  }

  /* ---------- C. the library itself cannot be fetched ---------- */
  {
    console.log('\n# PDF.js cannot be loaded at all');
    const ctx = await b.newContext(Object.assign({}, devices[DEV], { locale: 'cs-CZ' }));
    await ctx.route(/vendor\/pdf\.min\.js/, r => r.abort());
    const pg = await ctx.newPage();
    await pg.goto(URL, { waitUntil: 'load' });
    await pg.waitForSelector('#libEmpty', { timeout: 15000 });
    await pg.setInputFiles('#pick', path.join(PDFS, 'caravans_rules_en.pdf'));
    await pg.waitForSelector('#importMsg .warn.bad', { timeout: 30000 });
    const msg = await pg.locator('#importMsg').innerText();
    console.log('   ' + msg.replace(/\n/g, ' | '));
    ok(/knihovnu|library/i.test(msg), 'the app explains instead of hanging');
    await ctx.close();
  }

  /* ---------- D. a 24-page rulebook: how long and how big ---------- */
  {
    console.log('\n# a 24-page rulebook');
    const ctx = await b.newContext(Object.assign({}, devices[DEV], { locale: 'cs-CZ' }));
    const pg = await ctx.newPage();
    await pg.goto(URL, { waitUntil: 'networkidle' });
    const t0 = Date.now();
    await pg.setInputFiles('#pick', path.join(PDFS, 'velka_pravidla_cz.pdf'));
    await pg.waitForSelector('#importMsg .warn', { timeout: 120000 });
    const took = Date.now() - t0;
    console.log('   imported in ' + (took / 1000).toFixed(1) + ' s — ' +
      (await pg.locator('#importMsg').innerText()).replace(/\n/g, ' '));
    ok(took < 60000, 'import finishes in a sane time');
    const rec = await pg.evaluate(async () => {
      const d = await new Promise(r => { const q = indexedDB.open('rc.books.v2', 1); q.onsuccess = () => r(q.result); });
      const all = await new Promise(r => { const q = d.transaction('books').objectStore('books').getAll(); q.onsuccess = () => r(q.result); });
      const b = all[0];
      return {
        pages: b.pages.length, words: b.words,
        textBytes: JSON.stringify({ p: b.pages, i: b.index, h: b.headings }).length,
        pdfBytes: b.pdf.size,
        idx: Object.keys(b.index).length,
        sample: b.pages[3].lines.map(l => l.t).join(' ').slice(0, 90),
        all: b.pages.map(p => p.lines.map(l => l.t).join(' ')).join(' ')
      };
    });
    console.log('   ' + rec.pages + ' pages, ' + rec.words + ' words, ' + rec.idx + ' index terms');
    console.log('   stored: ' + (rec.textBytes / 1024).toFixed(0) + ' kB of text + ' +
      (rec.pdfBytes / 1024).toFixed(0) + ' kB of PDF');
    console.log('   p4: ' + rec.sample);
    ok(rec.pages === 24, 'all 24 pages');
    ok(['přísun','žetony','políčka','zaokrouhleno','velbloudů','vyhodnocení','přízně','poušť']
      .every(w => rec.all.indexOf(w) >= 0), 'diacritics all the way through, on every page');
    /* page through a few, timing each draw */
    await pg.locator('#libList .book .head').click();
    await pg.waitForFunction(() => document.querySelectorAll('#ovl .pbox').length > 0, null, { timeout: 30000 });
    let worst = 0;
    for (let i = 0; i < 5; i++) {
      const t1 = Date.now();
      await pg.click('#pNext');
      await pg.waitForFunction(n => document.querySelector('#pager .mid').innerText.indexOf(' ' + n + ' ') >= 0,
        i + 2, { timeout: 20000 });
      await pg.waitForFunction(() => document.querySelectorAll('#ovl .pbox').length > 0, null, { timeout: 30000 });
      worst = Math.max(worst, Date.now() - t1);
    }
    console.log('   slowest page turn: ' + worst + ' ms');
    ok(worst < 6000, 'turning a page stays quick');
    /* only one canvas is ever held */
    const canv = await pg.evaluate(() => document.querySelectorAll('canvas').length);
    ok(canv === 1, 'one canvas, not one per page');
    await ctx.close();
  }

  /* ---------- E. the old library from the previous version ---------- */
  {
    console.log('\n# a library left over from the old reader');
    const ctx = await b.newContext(Object.assign({}, devices[DEV], { locale: 'cs-CZ' }));
    const pg = await ctx.newPage();
    await pg.goto(URL, { waitUntil: 'networkidle' });
    await pg.evaluate(() => new Promise(done => {
      const r = indexedDB.open('rc.books.v1', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('books', { keyPath: 'id' });
      r.onsuccess = () => {
        const s = r.result.transaction('books', 'readwrite').objectStore('books');
        s.put({ id: 'old1', title: 'Pou¹tì', lang: 'cs', words: 10, pages: [{ n: 1, lines: [] }] });
        s.put({ id: 'old2', title: 'Qadesh', lang: 'en', words: 10, pages: [{ n: 1, lines: [] }] });
        s.transaction.oncomplete = () => { r.result.close(); done(); };
      };
    }));
    await pg.reload({ waitUntil: 'networkidle' });
    await pg.waitForSelector('#oldLib .warn', { timeout: 15000 });
    const note = await pg.locator('#oldLib').innerText();
    console.log('   ' + note.replace(/\n/g, ' ').slice(0, 150));
    ok(/2 knihy/.test(note), 'it counts them, in Czech plural');
    await pg.click('#killOld');
    await pg.waitForFunction(() => !document.querySelector('#oldLib .warn'), null, { timeout: 10000 });
    ok(true, 'and clears them on request');
    await ctx.close();
  }

  /* ---------- F. the reload-on-update guard does not loop ---------- */
  {
    console.log('\n# the service worker takes over without a reload loop');
    const ctx = await b.newContext(Object.assign({}, devices[DEV], { locale: 'cs-CZ' }));
    const pg = await ctx.newPage();
    let loads = 0;
    pg.on('load', () => loads++);
    await pg.goto(URL, { waitUntil: 'networkidle' });
    await pg.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 });
    const first = loads;
    await pg.waitForTimeout(2500);
    ok(loads === first, 'a first visit does not reload itself (' + loads + ' loads)');
    await pg.reload({ waitUntil: 'networkidle' });
    await pg.waitForTimeout(2500);
    ok(loads === first + 1, 'nor does the next one (' + loads + ' loads)');
    ok(await pg.locator('#libEmpty').isVisible(), 'and the app is up');
    await ctx.close();
  }

  await b.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall good');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('THREW', e); process.exit(1); });
