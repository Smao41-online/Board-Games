/* Rules coach — end to end on the phone it is used on. */
const { chromium, devices } = require('playwright');
const path = require('path');
const PDFS = process.env.RC_PDFS || path.join(__dirname, 'pdfs');
const SHOT = process.env.RC_SHOTS || path.join(__dirname, 'shots');
require('fs').mkdirSync(SHOT, { recursive: true });
const URL = (process.env.RC_URL || 'http://localhost:8755') + '/rules/index.html';
/* The phone this is actually used on. The SE 1st gen was the target until
   its owner moved to an iPhone 16 on a current iOS. */
const DEV = process.env.RC_DEVICE || 'iPhone 16';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };

(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const ctx = await b.newContext(Object.assign({}, devices[DEV], { locale: 'cs-CZ' }));
  const pg = await ctx.newPage();
  const errs = [];
  pg.on('pageerror', e => errs.push('pageerror: ' + e.message));
  pg.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });

  await pg.goto(URL, { waitUntil: 'networkidle' });
  console.log('\n# library loads');
  ok(await pg.locator('#libEmpty').isVisible(), 'empty library shown');

  /* ---------- 1. the Czech rulebook whose letters the old reader lost ---------- */
  console.log('\n# import: Czech with a custom glyph encoding, no /ToUnicode');
  await pg.setInputFiles('#pick', path.join(PDFS, 'vitezove_pousti_cz.pdf'));
  await pg.waitForSelector('#importMsg .warn', { timeout: 60000 });
  console.log('   ' + (await pg.locator('#importMsg').innerText()).replace(/\n/g, ' | '));
  ok((await pg.locator('#libList .book .t').first().innerText()).length > 0, 'book on the shelf');
  const meta = await pg.locator('#libList .book .m').first().innerText();
  console.log('   ' + meta.replace(/\n/g, ' '));
  ok(/🇨🇿/.test(meta), 'detected as Czech');
  ok(/kB|MB/.test(meta), 'the PDF is kept beside the text');

  /* the diacritics, end to end: stored text must hold the real letters */
  const stored = await pg.evaluate(async () => {
    const d = await new Promise(r => { const q = indexedDB.open('rc.books.v2', 1); q.onsuccess = () => r(q.result); });
    const all = await new Promise(r => { const q = d.transaction('books').objectStore('books').getAll(); q.onsuccess = () => r(q.result); });
    return all[0].pages.map(p => p.lines.map(l => l.t).join('\n')).join('\n');
  });
  for (const w of ['Vítězové pouště', 'Příprava hry', 'žetony', 'políčka', 'Každý hráč',
    'obdrží', 'přízně', 'Nejmladší', 'Průběh tahu', 'provedeš', 'vítězí', 'velbloudů', 'šest']) {
    ok(stored.indexOf(w) >= 0, 'diacritics survive: ' + w);
  }
  ok(stored.indexOf('¹') < 0 && stored.indexOf('ì') < 0 && stored.indexOf('ø') < 0,
    'no mojibake left over (¹ ì ø)');

  /* ---------- 2. the two-column rulebook: reading order ---------- */
  console.log('\n# import: two columns');
  await pg.setInputFiles('#pick', path.join(PDFS, 'qadesh_two_column_en.pdf'));
  await pg.waitForFunction(() => document.querySelectorAll('#libList .book').length === 2, null, { timeout: 60000 });
  const two = await pg.evaluate(async () => {
    const d = await new Promise(r => { const q = indexedDB.open('rc.books.v2', 1); q.onsuccess = () => r(q.result); });
    const all = await new Promise(r => { const q = d.transaction('books').objectStore('books').getAll(); q.onsuccess = () => r(q.result); });
    const b = all.find(x => /adesh/i.test(x.title));
    return { cols: b.pages[0].cols, text: b.pages[0].lines.map(l => l.t).join(' ') };
  });
  ok(two.cols === 2, 'two columns found (cols=' + two.cols + ')');
  const iOverview = two.text.indexOf('Two armies meet');
  const iCombat = two.text.indexOf('Combat is resolved hex by hex');
  const iVictory = two.text.indexOf('A camp is broken');
  ok(iOverview >= 0 && iCombat > iOverview && iVictory > iCombat,
    'left column is read before the right one');
  ok(two.text.indexOf('Two armies meet at the ford of the Orontes. One player commands') >= 0,
    'a line is not glued to the other column');

  /* ---------- 3. object-stream variant, which is what InDesign emits ---------- */
  console.log('\n# import: compressed object streams');
  await pg.setInputFiles('#pick', path.join(PDFS, 'karavany_objstm_cz.pdf'));
  await pg.waitForFunction(() => document.querySelectorAll('#libList .book').length === 3, null, { timeout: 60000 });
  const objn = await pg.evaluate(async () => {
    const d = await new Promise(r => { const q = indexedDB.open('rc.books.v2', 1); q.onsuccess = () => r(q.result); });
    const all = await new Promise(r => { const q = d.transaction('books').objectStore('books').getAll(); q.onsuccess = () => r(q.result); });
    const b = all.find(x => /Karavany|objstm/i.test(x.title));
    return { pages: b.pages.length, words: b.words, has: b.pages.map(p => p.lines.map(l => l.t).join(' ')).join(' ') };
  });
  ok(objn.pages === 2 && objn.words > 300, 'object-stream PDF read (' + objn.pages + ' pages, ' + objn.words + ' words)');
  ok(objn.has.indexOf('Zamíchejte destičky oáz') >= 0, 'its Czech text is intact');

  /* ---------- 3b. a rulebook set the way a real one is ----------
     A 4 mm gutter, and banners and a table crossing it. Projecting the page's
     whitespace straight down calls this one column and welds the two columns
     together line by line, which is what the user was looking at. */
  console.log('\n# import: two columns, tight gutter, banners across it');
  await pg.setInputFiles('#pick', path.join(PDFS, 'qadesh_uzka_mezera_cz.pdf'));
  await pg.waitForFunction(() => document.querySelectorAll('#libList .book').length === 4, null, { timeout: 60000 });
  const tight = await pg.evaluate(async () => {
    const d = await new Promise(r => { const q = indexedDB.open('rc.books.v2', 1); q.onsuccess = () => r(q.result); });
    const all = await new Promise(r => { const q = d.transaction('books').objectStore('books').getAll(); q.onsuccess = () => r(q.result); });
    const b = all.find(x => /mezera/i.test(x.title));
    return { cols: b.pages[0].cols, lines: b.pages[0].lines.map(l => l.t), text: b.pages[0].lines.map(l => l.t).join(' ') };
  });
  ok(tight.cols === 2, 'two columns found through the banners (cols=' + tight.cols + ')');
  ok(!tight.lines.some(l => /Přehled hry\s+Egyptský/.test(l)),
    'no line welds the left column to the right');
  const iPrehled = tight.text.indexOf('Dvě armády se střetnou');
  const iPriprava = tight.text.indexOf('Rozložte mapu tak');
  const iBanner = tight.text.indexOf('brod se dá přejít jen pěchotou');
  const iKolo = tight.text.indexOf('Každé kolo má čtyři fáze');
  ok(iPrehled >= 0 && iPriprava > iPrehled && iBanner > iPriprava && iKolo > iBanner,
    'left column, then right column, then the banner, then the next block');
  ok(tight.text.indexOf('Dvě armády se střetnou u brodu přes Orontes. Jeden hráč velí egyptským vozům') >= 0,
    'and a paragraph reads straight through');

  /* ---------- 3c. the worked-example sheet ----------
     What a real rulebook's example pages do, and what the user hit: the type is
     set narrower than the page, a paragraph runs round a figure, a full-width
     line is broken into runs by inline italics, and the map labels are printed
     twice for an outline. See the comment on EXAMPLES in make-rulebooks.js. */
  console.log('\n# import: narrow measure, prose round a figure, runs across the gutter');
  await pg.setInputFiles('#pick', path.join(PDFS, 'qadesh_priklady_cz.pdf'));
  await pg.waitForFunction(() => document.querySelectorAll('#libList .book').length === 5, null, { timeout: 60000 });
  const ex = await pg.evaluate(async () => {
    const d = await new Promise(r => { const q = indexedDB.open('rc.books.v2', 1); q.onsuccess = () => r(q.result); });
    const all = await new Promise(r => { const q = d.transaction('books').objectStore('books').getAll(); q.onsuccess = () => r(q.result); });
    const b = all.find(x => /příklady|priklady/i.test(x.title));
    const grab = n => {
      const lines = b.pages[n].lines, paras = {};
      for (const l of lines) (paras[l.p] || (paras[l.p] = [])).push(l.t);
      return { lines: lines.map(l => l.t), text: lines.map(l => l.t).join(' '),
        paras: Object.keys(paras).map(k => PDFText.joinLines(paras[k])) };
    };
    return { a: grab(0), b: grab(1) };
  });
  /* the lead paragraph is one printed line per row, italics and all. Judged run
     by run it came back as "Na tahu je Egypt. Egypt má vozy u brodu" /
     "Kádeši, zálohu drží na" / "a pěchotu v" — three lines, in that order. */
  ok(ex.a.lines.indexOf('Na tahu je Egypt. Egypt má vozy u brodu a pěchotu v Kádeši, zálohu drží na') >= 0
    && ex.a.lines.indexOf('háji a na stole vyloženy dvě karty reakcí, Zteč u brodu a Noční přesun přes vádí.') >= 0,
    'a line split by italics is put back together in print order');
  ok(!ex.a.lines.some(l => /^(a pěchotu v$|Kádeši, zálohu|městě, pěchotu)/.test(l)),
    'and no half of one is filed on its own');
  ok(ex.a.paras.some(p => /^Na tahu je Egypt\..*přes vádí\.$/.test(p)),
    'the whole lead is one paragraph, not three lines');
  /* page 2: a justified column set narrower than the page, nothing beside it.
     Measured against the page it sits in, every line of it "stopped short" and
     became a paragraph of its own — nine of them, one per line. */
  ok(ex.b.paras.length === 4,
    'a column set narrower than the page is not a paragraph per line ('
    + ex.b.paras.length + ' paragraphs, ' + ex.b.lines.length + ' lines)');
  ok(ex.b.paras.some(p => /^Zteč se ohlašuje.*snadný cíl\.$/.test(p))
    && ex.b.paras.some(p => /^Ústup se provádí.*jinak padá\.$/.test(p)),
    'its paragraphs read straight through');
  /* a word the publisher broke over the line end */
  ok(ex.b.lines.indexOf('zásobo-') >= 0, 'the page keeps the hyphen it prints');
  ok(ex.b.paras.some(p => /^Zásobování se vyhodnocuje.*vaše zásobovaná jednotka pak zůstává.*dalšího kola\.$/.test(p)),
    'and the paragraph puts the word back together');
  /* the measure changes where the figure ends, and the paragraph does not */
  ok(ex.a.paras.some(p => /^karta reakce leží na stole.*sáhne na figurky u brodu\.$/.test(p)),
    'prose running round a figure stays one paragraph past the figure');
  /* each numbered step is its own paragraph, even with no space after the dot */
  ok(ex.a.paras.some(p => /^1\.Egypt zahraje kartu Zteč.*svatého háje\.$/.test(p))
    && ex.a.paras.some(p => /^2\.Chetité odkryjí/.test(p)),
    'a numbered step with no space after the dot starts a paragraph');
  /* an outlined map label is drawn twice, and read once */
  ok(ex.a.lines.some(l => /^KÁDEŠ$/.test(l)) && !ex.a.text.includes('KÁDEŠKÁDEŠ'),
    'a label printed twice for its outline is read once');

  /* ---------- 3d. the import check ----------
     The corrections are not a pass over the PDF, they are how it is read, and
     they run on every page of every import. What the check adds is the only
     thing that was missing: being told how they went, so a rulebook you have
     just added does not have to be taken on trust. It reports and never
     refuses — a page of a map really does read as four columns. */
  console.log('\n# the import check');
  const card = await pg.locator('#importMsg').innerText();
  console.log('   ' + card.replace(/\n/g, ' | '));
  ok(/Kontrola sazby/.test(card), 'the check is shown with the book');
  ok(/Oříznut|trimmed/i.test(card) === false, 'this one is not trimmed, so it does not claim to be');
  ok(/Dělená slova spojena: [1-9]/.test(card), 'it counts the words it put back together');
  ok(/Sloupcová sazba/.test(card), 'and the pages set in columns');
  ok(!/⚠︎/.test(card), 'and flags nothing on a rulebook that read cleanly');
  ok((await pg.locator('#libList .warnline').count()) === 0,
    'so no warning on the shelf either');

  /* ---------- 4. search across every rulebook, then the hit on the page ---------- */
  console.log('\n# search');
  await pg.click('nav button[data-v="vFind"]');
  await pg.fill('#q', 'velbloud');
  await pg.waitForSelector('#hits .hit', { timeout: 15000 });
  const nHits = await pg.locator('#hits .hit').count();
  ok(nHits >= 2, 'hits in more than one book (' + nHits + ')');
  ok((await pg.locator('#hits .hit mark').count()) > 0, 'the word is marked in the snippet');

  /* the index and the snippet are built from paragraphs, so a word the
     publisher hyphenated over a line break is findable and showable */
  console.log('\n# a word broken over a line end is still a word');
  await pg.fill('#q', 'zásobovaná');
  await pg.waitForTimeout(700);          /* the box debounces; the old hits linger */
  await pg.waitForSelector('#hits .hit', { timeout: 15000 });
  const hyp = await pg.locator('#hits .hit').first().innerText();
  ok(/příklady|priklady/i.test(hyp), 'the page with "zásobo-/vaná" is found');
  ok(/zásobovaná/.test(hyp) && !/zásobo- vaná/.test(hyp),
    'and the snippet shows it whole: ' + JSON.stringify(hyp.replace(/\n/g, ' · ').slice(0, 90)));

  console.log('\n# search without diacritics finds the word with them');
  await pg.fill('#q', 'pousti');
  await pg.waitForTimeout(600);
  ok((await pg.locator('#hits .hit').count()) > 0, '"pousti" finds "poušti"');

  /* open the first hit — the rendered page with the highlight on it */
  await pg.fill('#q', 'velbloud');
  await pg.waitForSelector('#hits .hit');
  await pg.locator('#hits .hit').first().click();
  await pg.waitForSelector('#stage:not(.hide)', { timeout: 20000 });
  await pg.waitForFunction(() => document.querySelectorAll('#ovl .hbox').length > 0, null, { timeout: 30000 });
  const marks = await pg.locator('#ovl .hbox').count();
  ok(marks > 0, 'the hit is highlighted on the rendered page (' + marks + ' boxes)');
  const drawn = await pg.evaluate(() => {
    const c = document.getElementById('cv');
    const g = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let ink = 0;
    for (let i = 0; i < g.length; i += 4 * 97) if (g[i] < 200) ink++;
    return { w: c.width, h: c.height, ink: ink };
  });
  ok(drawn.w > 300 && drawn.ink > 20, 'the page is actually drawn (' + drawn.w + 'x' + drawn.h + ', ink ' + drawn.ink + ')');
  await pg.screenshot({ path: path.join(SHOT, '1-page-with-hit.png'), fullPage: true });

  /* ---------- 5. section chips ---------- */
  console.log('\n# section chips');
  const chips = await pg.locator('#jump .badge').allInnerTexts();
  console.log('   ' + chips.join(' / '));
  ok(chips.length >= 2, 'chips for the spine of the rulebook');

  /* ---------- 6. tap a paragraph, translation panel ---------- */
  console.log('\n# tap a paragraph on the rendered page');
  await ctx.route(/mymemory|lingva|translate\.googleapis|allorigins|codetabs/, r =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ responseData: { translatedText: 'TRANSLATED BY THE TEST' } }) }));
  const boxes = await pg.locator('#ovl .pbox').count();
  ok(boxes > 2, 'a tappable box per paragraph (' + boxes + ')');
  /* the biggest box on the page is a body paragraph, not a heading */
  const bodyIdx = await pg.evaluate(() => {
    let best = 0, area = -1;
    document.querySelectorAll('#ovl .pbox').forEach(n => {
      const a = n.offsetWidth * n.offsetHeight;
      if (a > area) { area = a; best = +n.dataset.p; }
    });
    return best;
  });
  /* bring it into the middle of the screen first. The biggest paragraph can be
     the last one on the page, and the bottom bar is fixed over it — a tap there
     hits the bar, exactly as it would on the phone before you scroll. */
  await pg.evaluate(i => document.querySelector('#ovl .pbox[data-p="' + i + '"]')
    .scrollIntoView({ block: 'center' }), bodyIdx);
  await pg.waitForTimeout(150);
  await pg.locator('#ovl .pbox[data-p="' + bodyIdx + '"]').click({ force: true });
  await pg.waitForSelector('#trBox .tr', { timeout: 15000 });
  await pg.waitForFunction(() => /TRANSLATED BY THE TEST/.test(document.getElementById('trBox').innerText), null, { timeout: 20000 });
  ok(/TRANSLATED BY THE TEST/.test(await pg.locator('#trBox').innerText()), 'translation shown under the page');
  ok((await pg.locator('#ovl .pbox.on').count()) === 1, 'the paragraph is marked on the page');
  const src = await pg.locator('#trBox .src').innerText();
  ok(src.length > 60, 'the original stays on screen: ' + JSON.stringify(src.slice(0, 50)));
  await pg.screenshot({ path: path.join(SHOT, '2-translation.png'), fullPage: true });

  /* a fingertip is wider than the gap between two paragraphs, and the boxes
     overlap wherever a table or a caption sits inside a block — so the tap is
     resolved against every box at once, nearest and most specific wins */
  const aim = await pg.evaluate(i => {
    const n = document.querySelector('#ovl .pbox[data-p="' + i + '"]');
    n.scrollIntoView({ block: 'center' });
    const s = document.getElementById('sheet').getBoundingClientRect();
    const r = n.getBoundingClientRect();
    return { x: r.left - s.left + r.width / 2, y: r.top - s.top - 4 };
  }, bodyIdx);
  const sheetBox = await pg.locator('#sheet').boundingBox();
  /* drop the current selection first, so landing on one is the thing proved */
  await pg.evaluate(() => { if (selPara >= 0) pickPara(selPara); });
  await pg.waitForFunction(() => document.querySelectorAll('#ovl .pbox.on').length === 0,
    null, { timeout: 10000 });
  await pg.mouse.click(sheetBox.x + aim.x, sheetBox.y + aim.y);
  await pg.waitForFunction(() => document.querySelectorAll('#ovl .pbox.on').length === 1,
    null, { timeout: 10000 });
  ok(true, 'a tap in the gap above a paragraph still lands on one');

  /* ---------- 7. zoom ---------- */
  console.log('\n# zoom');
  const w0 = await pg.evaluate(() => document.getElementById('cv').clientWidth);
  await pg.click('#zIn');
  await pg.waitForFunction(w => document.getElementById('cv').clientWidth > w + 20, w0, { timeout: 20000 });
  const w1 = await pg.evaluate(() => document.getElementById('cv').clientWidth);
  ok(w1 > w0, 'zoom in widens the page (' + w0 + ' → ' + w1 + ')');
  await pg.click('#zFit');
  await pg.waitForFunction(w => Math.abs(document.getElementById('cv').clientWidth - w) < 3, w0, { timeout: 20000 });
  ok(true, 'fit width comes back');

  /* ---------- 8. text view ---------- */
  console.log('\n# text view');
  await pg.click('#mText');
  await pg.waitForSelector('#pageBox p, #pageBox .h', { timeout: 10000 });
  ok(await pg.locator('#stage').isHidden(), 'the canvas is put away');
  const ptext = await pg.locator('#pageBox').innerText();
  ok(ptext.indexOf('velbloud') >= 0, 'the text of the same page is there');
  ok((await pg.locator('#pageBox mark').count()) > 0, 'the hit is marked in the text too');
  await pg.screenshot({ path: path.join(SHOT, '3-text-view.png'), fullPage: true });
  await pg.locator('#pageBox p').first().click();
  await pg.waitForSelector('#trBox .tr', { timeout: 15000 });
  ok(true, 'a paragraph can be tapped in the text view as well');
  await pg.click('#mPage');
  await pg.waitForSelector('#stage:not(.hide)');

  /* ---------- 8b. the selection window ----------
     The point of it: say exactly which part of the page to translate, instead
     of trusting the app to have guessed where a paragraph ends. */
  console.log('\n# drawing a selection window on the page');
  await pg.click('nav button[data-v="vLib"]');
  await pg.locator('#libList .book .head').filter({ hasText: 'mezera' }).click();
  await pg.waitForSelector('#stage:not(.hide)', { timeout: 20000 });
  await pg.waitForFunction(() => document.querySelectorAll('#ovl .pbox').length > 0, null, { timeout: 30000 });
  await pg.evaluate(() => window.scrollTo(0, 0));
  ok(await pg.locator('#mq').isHidden(), 'no window to start with');
  await pg.click('#bPick');
  ok(/t[áa]hni|drag/i.test(await pg.locator('#readMsg').innerText()), 'it says what to do');
  /* the biggest paragraph in the left column, near the top of the page */
  const target = await pg.evaluate(() => {
    const sheet = document.getElementById('sheet');
    let best = null, area = -1;
    document.querySelectorAll('#ovl .pbox').forEach(n => {
      if (n.offsetLeft + n.offsetWidth > sheet.offsetWidth * 0.5) return;
      if (n.offsetTop + n.offsetHeight > 330) return;
      const a = n.offsetWidth * n.offsetHeight;
      if (a > area) { area = a; best = n; }
    });
    return best && { l: best.offsetLeft, t: best.offsetTop, w: best.offsetWidth, h: best.offsetHeight };
  });
  ok(!!target, 'found a paragraph in the left column to drag over');
  const sb = await pg.locator('#sheet').boundingBox();
  await pg.mouse.move(sb.x + target.l + 2, sb.y + target.t + 2);
  await pg.mouse.down();
  await pg.mouse.move(sb.x + target.l + target.w / 2, sb.y + target.t + target.h / 2, { steps: 6 });
  await pg.mouse.move(sb.x + target.l + target.w - 2, sb.y + target.t + target.h - 2, { steps: 6 });
  await pg.mouse.up();
  await pg.waitForSelector('#trBox .tr', { timeout: 15000 });
  ok(await pg.locator('#mq').isVisible(), 'the window stays on the page');
  const picked = await pg.locator('#trBox .src').innerText();
  console.log('   picked: ' + JSON.stringify(picked.slice(0, 80)));
  ok(picked.length > 40, 'it picked up the text inside the window');
  ok(!/Rozložte mapu|Zamíchejte balíček/.test(picked),
    'and nothing from the other column');
  ok(await pg.locator('#bClear').isVisible(), 'and offers to clear it');
  await pg.waitForFunction(() => /TRANSLATED BY THE TEST/.test(document.getElementById('trBox').innerText),
    null, { timeout: 20000 });
  ok(true, 'and translated it');
  await pg.screenshot({ path: path.join(SHOT, '6-selection-window.png'), fullPage: true });

  await pg.click('#bClear');
  ok(await pg.locator('#mq').isHidden(), 'clearing takes the window away');

  /* a tap while picking is still a tap, not an empty window */
  await pg.click('#bPick');
  await pg.mouse.click(sb.x + target.l + 10, sb.y + target.t + 10);
  await pg.waitForFunction(() => document.querySelectorAll('#ovl .pbox.on').length === 1,
    null, { timeout: 10000 });
  ok(true, 'a tap inside the window mode still selects the paragraph');

  /* ---------- 8c. the iPhone's own selection, in the text view ---------- */
  console.log('\n# marking text by hand in the text view');
  await pg.click('#mText');
  await pg.waitForSelector('#pageBox p, #pageBox .h', { timeout: 10000 });
  await pg.evaluate(() => getSelection().removeAllRanges());
  ok(await pg.locator('#selBtn').isHidden(), 'no button until something is marked');
  const marked = await pg.evaluate(() => {
    const p = [...document.querySelectorAll('#pageBox p')].find(n => n.textContent.length > 80);
    if (!p) return '';
    const node = p.firstChild;
    const r = document.createRange();
    r.setStart(node, 10);
    r.setEnd(node, Math.min(70, node.length));
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
    return s.toString();
  });
  ok(marked.length > 20, 'marked a phrase: ' + JSON.stringify(marked.slice(0, 50)));
  await pg.waitForSelector('#selBtn:not(.hide)', { timeout: 10000 });
  ok(true, 'the translate-selection button appears');
  await pg.click('#doSel');
  await pg.waitForFunction(() => /TRANSLATED BY THE TEST/.test(document.getElementById('trBox').innerText),
    null, { timeout: 20000 });
  const src2 = await pg.locator('#trBox .src').innerText();
  ok(src2.replace(/\s+/g, ' ').indexOf(marked.replace(/\s+/g, ' ').trim().slice(0, 30)) >= 0,
    'and it translated exactly what was marked');
  await pg.screenshot({ path: path.join(SHOT, '7-native-selection.png'), fullPage: true });

  /* leave the reader as the next section expects to find it */
  await pg.click('#mPage');
  await pg.waitForSelector('#stage:not(.hide)', { timeout: 20000 });

  /* ---------- 9. paging ---------- */
  console.log('\n# paging');
  await pg.click('nav button[data-v="vLib"]');
  await pg.locator('#libList .book .head').filter({ hasText: 'Karavany' }).click();
  await pg.waitForSelector('#stage:not(.hide)');
  await pg.waitForFunction(() => document.querySelectorAll('#ovl .pbox').length > 0, null, { timeout: 30000 });
  const before = await pg.locator('#pager .mid').innerText();
  await pg.click('#pNext');
  await pg.waitForFunction(t => document.querySelector('#pager .mid').innerText !== t, before, { timeout: 20000 });
  ok((await pg.locator('#pager .mid').innerText()) !== before,
    'next page: ' + before + ' → ' + (await pg.locator('#pager .mid').innerText()));
  await pg.waitForFunction(() => document.querySelectorAll('#ovl .pbox').length > 0, null, { timeout: 30000 });
  ok((await pg.locator('#ovl .pbox').count()) > 0, 'the second page draws too');

  /* ---------- 9b. teaching the game ----------
     The one feature that asks a model. It must run on a tap and never on its
     own, it must say so when it has nobody to ask, and every page it cites
     must be checked against the app's own reading of the book before the card
     is shown — that is invariant 2, and it is the whole point of the card. */
  console.log('\n# teach me this game');
  await pg.click('nav button[data-v="vLib"]');
  await pg.locator('#libList .book .head').filter({ hasText: 'Karavany' }).click();
  await pg.waitForSelector('#stage:not(.hide)', { timeout: 30000 });

  /* a real sentence off the LAST page, so the mock can cite it as page 1 and
     the checker has to say where it actually is */
  const far = await pg.evaluate(() => {
    const p = cur.pages[cur.pages.length - 1];
    return { n: p.n, text: PDFText.joinLines(p.lines.map(l => l.t))
      .split(/\s+/).slice(0, 14).join(' ') };
  });

  let calls = 0;
  await ctx.route('**/teach-relay', async r => {
    calls++;
    const sent = JSON.parse(r.request().postData() || '{}');
    const body = {
      ok: true, model: 'claude-opus-5-6-test', lang: sent.lang,
      usage: { in: 9123, cached: 0, out: 1840 },
      teach: {
        game: 'Karavany solné stezky', players: '2–4 hráči, 60 minut',
        /* these are honest paraphrases of the fixture's own page 1, which is
           what a real summary reads like — the checker must pass them */
        goal: { text: 'Hráč vede karavanu přes poušť a prodává sůl ve městech.', page: 1 },
        setup: [{ text: 'Položte herní plán doprostřed stolu a rozdejte destičky oáz lícem dolů.', page: 1 }],
        flow: { text: 'Ve svém tahu provedeš přesně dvě akce a smíš provést dvakrát tutéž.', page: 1 },
        turn: [{ text: 'Pohybem posuneš karavanu o tolik políček, kolik ti zbývá velbloudů.', page: 1 }],
        end: { text: 'Hra končí na konci kola, ve kterém se vyčerpá pátá destička poptávky.', page: 1 },
        watch: [
          /* a page the rulebook does not have */
          { text: 'Velbloud nikdy neopouští poušť.', page: 99 },
          /* words that are on no page at all */
          { text: 'Zmrzlina se podává jen v pondělí u majáku a stojí dvě mušle.', page: 1 },
          /* real text, wrong page: the checker should point at the right one */
          { text: far.text, page: 1 }
        ],
        jargon: [{ term: 'Karavana', text: 'Deska, na kterou nakládáš kostky soli.', page: 1 }],
        missing: ['Pravidla neuvádějí, co se stane při remíze.']
      }
    };
    await r.fulfill({ status: 200, contentType: 'application/x-ndjson',
      body: JSON.stringify({ t: 'tick', s: 1 }) + '\n' +
            JSON.stringify({ t: 'done', body: JSON.stringify(body) }) + '\n' });
  });

  await pg.click('nav button[data-v="vTeach"]');
  await pg.waitForSelector('#teachGo');
  ok(calls === 0, 'opening the view asks nobody anything');
  await pg.click('#teachGo');
  await pg.waitForTimeout(400);
  ok(calls === 0, 'and with no relay set it still asks nobody');
  ok(/relay/i.test(await pg.locator('#teachBody').innerText()),
    'it says the relay is not set');

  await pg.evaluate(() => localStorage.setItem('rc.relay', 'https://example.test/teach-relay'));
  await pg.click('#teachGo');
  await pg.waitForSelector('#teachBody .teach', { timeout: 20000 });
  ok(calls === 1, 'with a relay set, one tap is exactly one call');

  const taught = await pg.locator('#teachBody .teach').innerText();
  console.log('   ' + taught.replace(/\n/g, ' | ').slice(0, 160) + '…');
  ok(/Karavany/.test(taught), 'the card names the game');
  ok(/Rozdejte|Položte/.test(taught), 'the setup steps are there');
  ok(/vyčerpá pátá destička/.test(taught), 'and how the game ends');
  ok(/remíze/.test(taught), 'and what the rulebook does not say');

  /* the citations, and the check behind them */
  const cites = await pg.locator('#teachBody .cite').count();
  const flagged = await pg.locator('#teachBody .cite.warnx').count();
  const footer = await pg.locator('#teachBody').innerText();
  console.log('   ' + cites + ' page references, ' + flagged + ' flagged');
  ok(cites >= 7, 'every claim carries the page it came from');
  ok(!/99/.test(footer), 'a page the book does not have is dropped, not shown');
  ok(flagged >= 1, 'the claim whose words are on no page is flagged');
  ok(/opravdu jsou|really carry/.test(footer),
    'the footer says how many of the cited pages really carry those words');

  /* the check itself, put through each of its verdicts. The end-to-end card
     above can only show that it fires; this shows what it decides, on text
     taken out of the book so there is nothing to argue with. */
  const verdicts = await pg.evaluate(n => {
    const chk = teachChecker();
    const words = p => PDFText.joinLines(cur.pages[p - 1].lines.map(l => l.t));
    const first = words(1).split(/\s+/).slice(6, 20).join(' ');
    /* a phrase made only of words the last page has and page 1 has not */
    const onP1 = new Set(PDFText.fold(words(1)).split(/[^a-z0-9]+/));
    const only = words(n).split(/\s+/)
      .filter(w => w.length >= 4 && !onP1.has(PDFText.fold(w))).slice(0, 6).join(' ');
    return {
      right: chk(first, 1),
      elsewhere: only.split(/\s+/).length >= 2 ? chk(only, 1) : null,
      elsewhereText: only,
      nowhere: chk('Zmrzlina se podává v pondělí u majáku za dvě mušle', 1),
      nopage: chk(first, 99),
      tooLittle: chk('ano ne', 1),
      lastText: only.slice(0, 60)
    };
  }, far.n);
  console.log('   ' + JSON.stringify(verdicts));
  ok(verdicts.right.state === 'ok', 'text off page 1, cited as page 1: accepted');
  ok(!verdicts.elsewhere ||
     (verdicts.elsewhere.state === 'bad' && verdicts.elsewhere.page === far.n),
    'text only the last page carries, cited as page 1: flagged, and sent to page ' + far.n);
  ok(verdicts.nowhere.state === 'bad' && !verdicts.nowhere.page,
    'text off no page at all: flagged, with nowhere to send you');
  ok(verdicts.nopage.state === 'bad', 'a page the book does not have: flagged');
  ok(verdicts.tooLittle.state === 'off',
    'too little to go on: reported as unchecked, not wrongly flagged');

  /* a reference is a way back into the rulebook */
  await pg.locator('#teachBody .cite').first().click();
  await pg.waitForSelector('#vRead.on', { timeout: 15000 });
  ok(await pg.locator('#vRead').evaluate(n => n.classList.contains('on')),
    'tapping a page reference opens the rulebook there');

  /* written once, then it is the phone's */
  await pg.reload({ waitUntil: 'networkidle' });
  await pg.click('nav button[data-v="vLib"]');
  await pg.locator('#libList .book .head').filter({ hasText: 'Karavany' }).click();
  await pg.waitForSelector('#stage:not(.hide)', { timeout: 30000 });
  await pg.click('nav button[data-v="vTeach"]');
  await pg.waitForSelector('#teachBody .teach', { timeout: 15000 });
  ok(calls === 1, 'after a reload the summary is read from the phone, not rewritten');

  /* ---------- 9c. the screen stays on, and a cut stream is retried ----------
     The phone locking itself mid-request is what the owner actually hit, and
     from the page it does not look like an error: the stream simply ends,
     with no `done` and no `error` to report. A page cannot touch iOS's
     Auto-Lock — Apple exposes no such API — so it asks for a screen wake lock
     instead, inside the tap (invariant 3). That can still be refused, so a
     stream that ends saying nothing is tried once more rather than reported
     as a failure; the relay keeps each answer by content for a month, so the
     second request is normally answered from its cache. */
  console.log('\n# keeping the screen on, and surviving a sleep');
  await pg.evaluate(() => {
    window.__wake = { asked: 0, released: 0 };
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: {
      request() {
        window.__wake.asked++;
        return Promise.resolve({
          release() { window.__wake.released++; return Promise.resolve(); },
          addEventListener() {}
        });
      }
    } });
  });

  /* the first attempt ends after one tick and says nothing more: a sleep */
  let cut = 0;
  await ctx.route('**/teach-relay', async r => {
    if (cut === 0) { cut++; calls++;
      return r.fulfill({ status: 200, contentType: 'application/x-ndjson',
        body: JSON.stringify({ t: 'tick', s: 1 }) + '\n' }); }
    return r.fallback();
  });

  await pg.evaluate(() => { cur.teach = null; buildTeach(); });
  await pg.waitForSelector('#teachGo');
  await pg.click('#teachGo');
  await pg.waitForSelector('#teachBody .teach', { timeout: 30000 });

  const wk = await pg.evaluate(() => window.__wake);
  console.log('   wake lock asked ' + wk.asked + ', released ' + wk.released +
              '; relay called ' + (cut + 1) + ' times');
  ok(wk.asked >= 1, 'tapping the button asks to hold the screen on');
  ok(wk.released >= 1, 'and the hold is let go once the summary is written');
  ok(cut === 1, 'the stream that ended saying nothing was not reported as the answer');
  ok(await pg.locator('#teachBody .teach').count() === 1,
    'it was tried again and the card came out of the second attempt');
  ok(!/Failed|Nepovedlo/.test(await pg.locator('#teachBody').innerText()),
    'the owner never sees a failure for a phone that went to sleep');

  /* ---------- 9d. answering a typed question ----------
     The other half of invariant 2. Searching shows you the page and you read
     the rule; this answers in the app's own words, which means it can be
     wrong in a way a search result cannot. So the things worth asserting are
     not that a good answer comes out — it is mocked — but that it costs a
     tap, that every page it names is checked, and above all that "the
     rulebook does not say" comes out as a refusal to answer rather than as a
     thin answer with a citation stapled to it. */
  console.log('\n# answering a typed question');
  let askCalls = 0, askedQ = [];
  await ctx.route('**/teach-relay', async r => {
    const sent = JSON.parse(r.request().postData() || '{}');
    if (sent.mode !== 'ask') return r.fallback();
    askCalls++; askedQ.push(sent.question);
    /* a question about something no rulebook prints: the honest answer is no */
    const out = /počasí|weather/i.test(sent.question)
      /* a model that says "not covered" and then answers anyway: the card
         must drop the answer, not print it under the refusal */
      ? { covered: 'no', short: 'Pravidla o tom nic neříkají.',
          answer: [{ text: 'Za deště se karavana pohybuje o jedno pole méně.', page: 1 }],
          /* an example on a refusal is the same invented rule in softer
             clothing, so the card must drop this too */
          example: { text: 'Prší, takže jdeš o pole míň.', page: 1 },
          missing: 'Pravidla neuvádějí žádné počasí ani jeho vliv na pohyb.' }
      : { covered: 'yes',
          short: 'Karavanu vede každý hráč přes poušť a prodává sůl ve městech.',
          /* an honest paraphrase of the fixture's own page 1, so the check passes */
          answer: [{ text: 'Hráč vede karavanu přes poušť a prodává sůl ve městech.', page: 1 }],
          /* invented prose on purpose: an example is an illustration, so it
             must NOT be put through the citation check and must not be
             counted among the cited pages */
          example: { text: 'Dojedeš do Siwy se třemi kostkami soli a prodáš dvě.', page: 1 },
          missing: null };
    await r.fulfill({ status: 200, contentType: 'application/x-ndjson',
      body: JSON.stringify({ t: 'tick', s: 1 }) + '\n' +
            JSON.stringify({ t: 'done', body: JSON.stringify({
              ok: true, ask: out, question: sent.question,
              model: 'gemini-test', lang: sent.lang,
              usage: { in: 9100, cached: 8800, out: 120 } }) }) + '\n' });
  });

  await pg.click('nav button[data-v="vFind"]');
  /* The feature was unfindable once: the bar was built only by typing or by
     changing scope, so opening the view showed nothing and there was no state
     in which you could see that asking existed at all. Entering the view has
     to say so, before anything is typed. */
  await pg.evaluate(() => { document.getElementById('q').value = ''; buildAskBar(); });
  ok(/celou otázku|whole question/i.test(await pg.locator('#askBar').innerText()),
    'opening the search view says an answer is possible, before anything is typed');

  await pg.fill('#q', 'Kolik karet se líže na začátku?');
  await pg.waitForTimeout(350);
  ok(/jednu hru|one game/i.test(await pg.locator('#askBar').innerText()),
    'with the whole shelf in scope it asks which game, rather than guessing');
  ok(askCalls === 0, 'typing a question asks nobody anything');

  await pg.evaluate(() => { localStorage.removeItem('rc.relay'); buildAskBar(); });
  ok(/relay/i.test(await pg.locator('#askBar').innerText()),
    'and with no relay it says so, without hiding the free search');
  await pg.evaluate(() => {
    localStorage.setItem('rc.relay', 'https://example.test/teach-relay'); buildAskBar(); });

  await pg.locator('#scope .badge').filter({ hasText: 'Karavany' }).click();
  await pg.waitForSelector('#askGo', { timeout: 10000 });
  ok(askCalls === 0, 'and scoping to one book still asks nobody');

  await pg.click('#askGo');
  await pg.waitForSelector('#answer .card .ashort', { timeout: 30000 });
  ok(askCalls === 1, 'one tap is exactly one question');
  ok(askedQ[0] === 'Kolik karet se líže na začátku?', 'the question reached the relay verbatim');
  const ans = await pg.locator('#answer').innerText();
  console.log('   ' + ans.replace(/\n/g, ' | ').slice(0, 150) + '…');
  ok(/Karavanu vede/.test(ans), 'the one-sentence answer is shown first');
  ok((await pg.locator('#answer .cite').count()) >= 1, 'the answer carries the page it came from');
  ok(/opravdu jsou|really carry/.test(ans), 'and that page was checked against the book');

  /* the worked example */
  ok((await pg.locator('#answer .aex').count()) === 1, 'a worked example is shown');
  ok(/Siwy/.test(ans), 'with the situation the model made up');
  ok(/ukázka|shows how/i.test(ans),
    'labelled as an illustration, not as text from the rulebook');
  ok((await pg.locator('#answer .aex .cite.warnx').count()) === 0,
    'and never flagged as a bad citation, which invented prose always would be');
  ok(/1 z 1|1 of 1/.test(ans),
    'the example is not counted among the cited pages — only the real claim is');

  /* asked twice is asked once */
  await pg.click('#askGo');
  await pg.waitForTimeout(500);
  ok(askCalls === 1, 'the same question again is read from the phone, not asked twice');
  await pg.click('#askAgain');
  /* the card already shows .ashort, so waiting on a selector proves nothing
     here — wait for the call itself */
  for (let i = 0; i < 100 && askCalls < 2; i++) await pg.waitForTimeout(100);
  ok(askCalls === 2, 'and "ask again" is a deliberate second call');

  /* the part that matters: a rulebook that does not say */
  await pg.fill('#q', 'Jak počasí ovlivňuje pohyb karavany?');
  await pg.waitForTimeout(350);
  await pg.click('#askGo');
  /* Wait for THIS question's card, not for words that could be in the last
     one: a looser wait here matched the previous answer the moment the
     example note was added, because that note contains "není" too, and every
     assertion below then ran against the wrong card and failed. */
  await pg.waitForFunction(q => {
    const n = document.querySelector('#answer .aq');
    return n && n.textContent.trim() === q;
  }, 'Jak počasí ovlivňuje pohyb karavany?', { timeout: 30000 });
  const no = await pg.locator('#answer').innerText();
  console.log('   ' + no.replace(/\n/g, ' | ').slice(0, 130) + '…');
  ok(/v pravidlech to není|does not cover/i.test(no),
    'a question the rulebook does not answer is refused, in those words');
  ok((await pg.locator('#answer .tlist li').count()) === 0,
    'and an answer sent anyway is dropped, not printed under the refusal');
  ok(!/deště/.test(no), 'the invented rule reaches the card nowhere');
  ok((await pg.locator('#answer .aex').count()) === 0,
    'and no example either: an example on a refusal is the same rule in softer clothing');
  ok(!/Prší/.test(no), 'so its wording never reaches the card');
  ok(/počasí/.test(no), 'it says what the rulebook would have had to state');
  ok((await pg.locator('#answer #askBgg2').count()) === 1,
    'the question is handed on to BGG instead');

  /* switching language mid-question must not strand the bar in the old one */
  await pg.click('#lEn');
  await pg.waitForTimeout(250);
  ok(/Answer from the rulebook|whole question|one game/i.test(
      await pg.locator('#askBar').innerText()),
    'switching language rebuilds the ask bar with it');
  await pg.click('#lCs');
  await pg.waitForTimeout(250);

  /* a citation is a way back into the rulebook, here as in the summary */
  await pg.fill('#q', 'Kolik karet se líže na začátku?');
  await pg.waitForTimeout(350);
  await pg.click('#askGo');
  await pg.waitForSelector('#answer .cite', { timeout: 30000 });
  await pg.locator('#answer .cite').first().click();
  await pg.waitForSelector('#vRead.on', { timeout: 15000 });
  ok(true, 'tapping the page reference opens the rulebook there');

  /* ---------- 10. drop the PDF, keep the text ---------- */
  console.log('\n# drop a PDF, keep its text');
  pg.on('dialog', d => d.accept());
  await pg.click('nav button[data-v="vLib"]');
  await pg.locator('#libList .book').first().locator('.more').click();
  await pg.locator('#libList [data-drop]').first().click();
  await pg.waitForFunction(() => document.querySelectorAll('#libList .book .ico').length &&
    [...document.querySelectorAll('#libList .book .ico')].some(n => n.textContent.trim() === '📝'),
    null, { timeout: 15000 });
  ok(true, 'the book is now text only');
  await pg.locator('#libList .book').first().locator('.head').click();
  await pg.waitForSelector('#pageBox p, #pageBox .h', { timeout: 15000 });
  ok(await pg.locator('#stage').isHidden(), 'it opens in the text view');
  ok(/PDF/.test(await pg.locator('#readMsg').innerText()), 'and says why');
  await pg.click('nav button[data-v="vFind"]');
  await pg.fill('#q', 'velbloud');
  await pg.waitForTimeout(700);
  ok((await pg.locator('#hits .hit').count()) > 0, 'searching it still works');

  /* ---------- 11. both languages ---------- */
  console.log('\n# interface language');
  await pg.click('#lEn');
  await pg.click('nav button[data-v="vSet"]');
  ok(/storage/i.test(await pg.locator('#vSet').innerText()), 'English interface');
  const st = await pg.locator('#storeInfo').innerText();
  console.log('   ' + st);
  ok(/kB|MB/.test(st), 'storage reports text and PDFs');
  await pg.click('#lCs');
  ok(/úložiště/i.test(await pg.locator('#vSet').innerText()), 'back to Czech');
  const cz = await pg.locator('#libList, #vSet').first().innerText();
  await pg.click('nav button[data-v="vLib"]');
  const plur = await pg.locator('#libList .book .m').allInnerTexts();
  console.log('   ' + plur.join(' / ').replace(/\n/g, ' '));
  ok(plur.some(s => / stran| strany| strana/.test(s)), 'Czech plurals on the shelf');

  /* ---------- 12. offline, second visit ---------- */
  console.log('\n# offline after the first visit');
  await pg.waitForTimeout(1500);
  await ctx.setOffline(true);
  await pg.reload({ waitUntil: 'load' });
  await pg.waitForSelector('#libList .book', { timeout: 20000 });
  ok((await pg.locator('#libList .book').count()) === 5, 'the shelf is there with no signal');
  await pg.locator('#libList .book .head').filter({ hasText: 'two column' }).click();
  await pg.waitForSelector('#stage:not(.hide)', { timeout: 20000 });
  await pg.waitForFunction(() => document.querySelectorAll('#ovl .pbox').length > 0, null, { timeout: 40000 });
  ok(true, 'and a page still draws with no signal');
  await pg.screenshot({ path: path.join(SHOT, '4-offline.png'), fullPage: true });
  await ctx.setOffline(false);

  console.log('\n# page errors');
  const real = errs.filter(e => !/favicon|manifest|standard_fonts|Failed to load resource/i.test(e));
  for (const e of real) console.log('   ' + e);
  ok(real.length === 0, 'no page errors');

  await b.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall good');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('THREW', e); process.exit(1); });
