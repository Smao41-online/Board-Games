/* Generate test rulebooks. Playwright renders HTML to A4 PDF, which is the
   closest thing to a publisher's file we can make without one. */
const { chromium } = require('playwright');
const path = require('path');
const OUT = process.argv[2] || path.join(__dirname, 'pdfs');
const fs = require('fs');
fs.mkdirSync(OUT, { recursive: true });

const base = `
@page { size: A4; margin: 18mm 16mm; }
body { font: 10.5pt/1.45 Georgia, 'Times New Roman', serif; color:#111; margin:0 }
h1 { font-size: 26pt; margin: 0 0 6pt; font-family: Helvetica, Arial, sans-serif }
h2 { font-size: 15pt; margin: 14pt 0 5pt; font-family: Helvetica, Arial, sans-serif;
     border-bottom: 1px solid #999; padding-bottom: 2pt }
h3 { font-size: 11.5pt; margin: 10pt 0 3pt; font-family: Helvetica, Arial, sans-serif }
p  { margin: 0 0 7pt; text-align: justify }
ul { margin: 0 0 7pt 14pt; padding:0 }
li { margin: 0 0 3pt }
table { border-collapse: collapse; width: 100%; font-size: 9.5pt; margin: 6pt 0 10pt }
th,td { border: 1px solid #888; padding: 3pt 5pt; text-align: left }
th { background:#eee; font-family: Helvetica, Arial, sans-serif }
.page-break { break-before: page }
.two { column-count: 2; column-gap: 11mm; column-fill: auto }
.tight { column-count: 2; column-gap: 4mm; column-fill: auto }
.full { column-span: all }
h1.full, h2.full { column-span: all }
.banner { column-span: all; background:#ddd; border:1px solid #888; padding:4pt 6pt;
          margin:8pt 0; font-family: Helvetica, Arial, sans-serif; font-size:11pt }

/* the worked-example sheet: type set narrower than the page, prose round a
   figure, steps beside a card, and a map whose labels are printed twice */
.measure { width: 68%; }
.lead { margin-bottom: 10pt }
.figwrap::after { content:''; display:block; clear:both }
.fig { float:right; width: 34%; height: 26mm; margin: 0 0 4pt 5mm;
       border:1px solid #888; background:#eee; font-size:8pt; text-align:center;
       padding-top: 11mm; box-sizing:border-box }
.exrow { display:flex; gap: 7mm; margin: 10pt 0 }
.exsteps { width: 58% }
.excard { width: 35%; border:1px solid #888; padding: 4pt; font-size: 8pt }
.cardname { font-family: Helvetica, Arial, sans-serif; font-size: 9pt;
            text-align:center; margin-bottom: 3pt }
.step { margin: 0 0 6pt; text-indent: -8pt; padding-left: 8pt }
.map { position: relative; height: 24mm; border:1px solid #888; margin-top: 8pt }
.lbl { position:absolute; font-family: Helvetica, Arial, sans-serif; font-size:7pt }
`;

const EN = `
<h1>Caravans of the Salt Road</h1>
<p>A trading game for two to four merchants, aged ten and up, lasting about
sixty minutes. Each player leads a caravan across the desert, paying tolls at
every oasis and selling salt in the cities of the coast.</p>

<h2>Components</h2>
<ul>
  <li>1 game board showing the desert and five cities</li>
  <li>60 salt cubes in white plastic</li>
  <li>44 camel tokens, 11 in each player colour</li>
  <li>30 toll coins in values of 1, 3 and 5</li>
  <li>4 caravan boards and 4 wooden markers</li>
</ul>

<h2>Setup</h2>
<p>Place the board in the middle of the table. Shuffle the oasis tiles face
down and deal one to each space marked with a well. Each player takes a caravan
board, eleven camels in their colour, and three toll coins of value one.</p>
<p>The starting player is whoever last crossed a desert. Give them the compass
marker. In a two player game, remove the cities of Zafir and Meknes from play
and return their demand tiles to the box.</p>

<h2>The Turn</h2>
<p>On your turn you take exactly two actions, and you may take the same action
twice. The available actions are move, load, sell and rest.</p>
<h3>Move</h3>
<p>Move your caravan up to as many spaces as you have camels remaining. Every
time you enter an oasis you pay a toll of one coin to the bank, or two coins if
another caravan is already there.</p>
<h3>Load</h3>
<p>If your caravan is standing in a salt pan, take salt cubes up to the carrying
capacity of your caravan. A caravan carries one cube for every two camels,
rounded down, and never more than six.</p>
<h3>Sell</h3>
<p>In a city, sell any number of salt cubes at the price shown on the city's
demand tile. Each cube sold moves the demand marker one step down, so the
fourth cube is worth considerably less than the first.</p>

<h2>Scoring</h2>
<p>The game ends at the end of the round in which the fifth demand tile is
exhausted. Players then score victory points as follows.</p>
<table>
  <tr><th>Source</th><th>Points</th></tr>
  <tr><td>Each coin in your treasury</td><td>1</td></tr>
  <tr><td>Each salt cube still carried</td><td>0</td></tr>
  <tr><td>Each city where you sold the most salt</td><td>5</td></tr>
  <tr><td>Each camel lost to the desert</td><td>&minus;2</td></tr>
</table>
<p>The player with the most points is the winner. Ties are broken in favour of
the player with the most camels remaining, and then in favour of the player
closest to the city of Taghaza.</p>

<h2>End of Game</h2>
<p>If two or more caravans run out of camels in the same round, the game ends
immediately and the player with the fewest coins is removed from the scoring
entirely. This rule is often forgotten and it decides close games.</p>
`;

const CS = `
<h1>Karavany solné stezky</h1>
<p>Obchodní hra pro dva až čtyři kupce od deseti let, na zhruba šedesát minut.
Každý hráč vede karavanu přes poušť, platí clo u každé oázy a prodává sůl
v přístavních městech na pobřeží.</p>

<h2>Komponenty</h2>
<ul>
  <li>1 herní plán s pouští a pěti městy</li>
  <li>60 bílých kostek soli</li>
  <li>44 velbloudů, po jedenácti v barvě každého hráče</li>
  <li>30 mincí na clo v hodnotách 1, 3 a 5</li>
  <li>4 desky karavan a 4 dřevěné ukazatele</li>
</ul>

<h2>Příprava</h2>
<p>Položte herní plán doprostřed stolu. Zamíchejte destičky oáz lícem dolů
a rozdejte po jedné na každé políčko se studnou. Každý hráč si vezme desku
karavany, jedenáct velbloudů své barvy a tři mince v hodnotě jedna.</p>
<p>Začínajícím hráčem je ten, kdo naposledy přešel poušť; dejte mu ukazatel
kompasu. Ve hře dvou hráčů vraťte města Zafír a Meknés do krabice i s jejich
destičkami poptávky — v takové hře se o jejich přízeň nehraje.</p>

<h2>Průběh tahu</h2>
<p>Ve svém tahu provedeš přesně dvě akce a smíš provést i dvakrát tutéž.
Na výběr jsou pohyb, naložení, prodej a odpočinek.</p>
<h3>Pohyb</h3>
<p>Posuň svou karavanu o tolik políček, kolik ti zbývá velbloudů. Pokaždé, když
vstoupíš do oázy, zaplatíš do banku clo jedné mince; pokud tam už stojí jiná
karavana, zaplatíš mince dvě.</p>
<h3>Naložení</h3>
<p>Stojí-li tvá karavana na solné pánvi, naber kostky soli až do nosnosti své
karavany. Karavana unese jednu kostku za každé dva velbloudy, zaokrouhleno
dolů, nikdy však více než šest kostek.</p>
<h3>Prodej</h3>
<p>Ve městě prodej libovolný počet kostek soli za cenu uvedenou na destičce
poptávky daného města. Každá prodaná kostka posune ukazatel poptávky o jeden
stupeň dolů, takže čtvrtá kostka vynese podstatně méně než první.</p>

<h2>Bodování</h2>
<p>Hra končí na konci kola, ve kterém se vyčerpá pátá destička poptávky. Hráči
poté získají vítězné body takto.</p>
<table>
  <tr><th>Zdroj</th><th>Body</th></tr>
  <tr><td>Za každou minci v pokladnici</td><td>1</td></tr>
  <tr><td>Za každou nesenou kostku soli</td><td>0</td></tr>
  <tr><td>Za každé město, kde jsi prodal nejvíc soli</td><td>5</td></tr>
  <tr><td>Za každého velblouda ztraceného v poušti</td><td>&minus;2</td></tr>
</table>
<p>Vítězem je hráč s nejvíce body. Při shodě vítězí hráč s více zbývajícími
velbloudy a poté ten, kdo stojí blíž městu Taghaza.</p>

<h2>Konec hry</h2>
<p>Pokud ve stejném kole dojdou velbloudi dvěma nebo více karavanám, hra končí
okamžitě a hráč s nejméně mincemi se vůbec neúčastní závěrečného bodování.
Na tohle pravidlo se často zapomíná a rozhoduje těsné partie.</p>
<h2>Příklad sporné situace</h2>
<p>Řekněme, že tvá karavana má šest velbloudů a stojí v oáze Síwa. Chceš se
přesunout o čtyři políčka na solnou pánev a hned naložit. To jsou dvě akce:
pohyb a naložení. Nosnost je tři kostky (šest velbloudů děleno dvěma), takže
víc než tři kostky naložit nesmíš, i když je na pánvi soli dost.</p>
`;

/* Two columns, which is how a real rulebook is set and the case that breaks
   reading order: joined by baseline the two columns interleave into nonsense. */
const TWO = `
<h1 class="full">Qadesh — Chariots of the Orontes</h1>
<div class="two">
<h2>Overview</h2>
<p>Two armies meet at the ford of the Orontes. One player commands the Egyptian
chariotry, the other the Hittite coalition. The game lasts eight rounds, or
until one camp is broken.</p>
<h2>Setup</h2>
<p>Lay out the map with the river running north to south. The Egyptian player
places the divisions of Amun and Re on the western bank, then the Hittite player
places every chariot unit on the eastern bank within three hexes of the city.</p>
<p>Shuffle the order deck and deal three cards to each commander. Put the morale
markers on the eight of their tracks.</p>
<h2>Sequence of Play</h2>
<p>Each round has four phases, resolved in order: orders, movement, combat and
morale. A phase is finished by both players before the next begins, and a card
played out of phase is simply returned to its owner's hand.</p>
<h3>Orders</h3>
<p>Both commanders choose one card in secret and reveal together. The higher
number moves first, and the lower number draws a replacement card.</p>
<h3>Movement</h3>
<p>Chariots move up to four hexes on open ground, two in scrub, and may not
enter the marsh at all. Infantry moves two hexes anywhere and may cross the ford
at a cost of its whole movement.</p>
<h3>Combat</h3>
<p>Combat is resolved hex by hex, attacker's choice of order. Compare the
attacker's strength with the defender's and consult the table on the back of
this sheet; the river counts as one step in the defender's favour.</p>
<h2>Scoring and Victory</h2>
<p>A camp is broken when its morale track reaches zero. If neither camp breaks
by the end of the eighth round, count the hexes of the eastern bank each army
holds; the larger count wins, and a tie is a historical draw.</p>
<h2>End of Game</h2>
<p>The game ends the moment a morale track reaches zero, in the middle of a
phase if need be. Do not finish the round: the broken army is simply gone, and
any attack in progress is called off with no result.</p>
</div>
`;

/* The case a real rulebook actually is, and the one the first column finder
   missed: a narrow gutter, and full-width banners and tables that cross it, so
   the empty strip between the columns is interrupted several times down the
   page. Czech, because that is the edition the user owns. */
const TIGHT = `
<h1 class="full">Qadesh — vozy na Orontu</h1>
<div class="tight">
<h2>Přehled hry</h2>
<p>Dvě armády se střetnou u brodu přes Orontes. Jeden hráč velí egyptským
vozům, druhý chetitské koalici. Hra trvá osm kol, nebo dokud se jeden tábor
nezhroutí.</p>
<h2>Příprava</h2>
<p>Rozložte mapu tak, aby řeka tekla od severu k jihu. Egyptský hráč umístí
oddíly Amona a Rea na západní břeh, chetitský hráč pak postaví všechny vozy na
východní břeh do tří polí od města.</p>
<p>Zamíchejte balíček rozkazů a rozdejte každému veliteli tři karty. Ukazatele
morálky postavte na osmičku jejich stupnice.</p>
<div class="banner">Důležité: brod se dá přejít jen pěchotou, nikdy vozy.</div>
<h2>Průběh kola</h2>
<p>Každé kolo má čtyři fáze v tomto pořadí: rozkazy, pohyb, boj a morálka.
Fázi dokončí oba hráči dřív, než začne další; karta zahraná mimo svou fázi se
prostě vrací majiteli do ruky.</p>
<h3>Rozkazy</h3>
<p>Oba velitelé tajně zvolí jednu kartu a odkryjí ji společně. Vyšší číslo
táhne první, nižší si lízne náhradní kartu.</p>
<h3>Pohyb</h3>
<p>Vozy se pohybují až o čtyři pole po otevřeném terénu, o dvě v křoví, a do
bažiny nesmějí vůbec. Pěchota jde dvě pole kamkoli a za celý svůj pohyb smí
přejít brod.</p>
<div class="banner">Příklad: vůz v křoví u brodu má pohyb dvě pole, ne čtyři.</div>
<h3>Boj</h3>
<p>Boj se vyhodnocuje pole po poli, v pořadí, které zvolí útočník. Porovnej
sílu útočníka se silou obránce a najdi výsledek v tabulce; řeka počítá jeden
stupeň ve prospěch obránce.</p>
<h2>Bodování a vítězství</h2>
<p>Tábor se zhroutí, jakmile jeho stupnice morálky klesne na nulu. Pokud se do
konce osmého kola nezhroutí ani jeden, spočítejte pole východního břehu, která
každá armáda drží; vyšší počet vyhrává a shoda je historická remíza.</p>
<h2>Konec hry</h2>
<p>Hra končí v okamžiku, kdy stupnice morálky klesne na nulu, klidně uprostřed
fáze. Kolo se nedohrává: zlomená armáda je prostě pryč a probíhající útok se
odvolá bez výsledku.</p>
</div>
<table class="full">
  <tr><th>Síla</th><th>Výsledek na souši</th><th>Výsledek u řeky</th></tr>
  <tr><td>1 : 1</td><td>obránce ustupuje</td><td>bez výsledku</td></tr>
  <tr><td>2 : 1</td><td>obránce padá</td><td>obránce ustupuje</td></tr>
  <tr><td>3 : 1</td><td>obránce padá, vozy postupují</td><td>obránce padá</td></tr>
</table>
`;

/* The worked-example sheet, which is the shape that defeated everything above.
   Four things a publisher does and a generated rulebook never did:

   — The type is set narrower than the page. A rulebook leaves a wide outer
     margin and hangs page numbers and captions in it, so the measure is maybe
     two thirds of the trim. Judged against the band it sits in, every line of
     a justified column then looks like it "stopped short", and every line
     becomes a paragraph of its own: tap one and you get a line, not the
     paragraph around it.
   — The prose runs round a figure, so a paragraph starts narrow and finishes
     full width. One figure for the measure cuts that paragraph where the
     picture ends.
   — A full-width line is broken into runs by inline italics. One run spans the
     gutter and the next sits inside a column, so the single printed line is
     torn in two and the halves are filed in different places — the sentence
     comes back scrambled, which is what tapping it returns.
   — A label on a map is printed twice, stroke under fill, to give it an
     outline: "KÁDEŠKÁDEŠ".  */
const EXAMPLES = `
<h1 class="measure">Qadesh — podrobné příklady</h1>
<p class="measure lead">Na tahu je Egypt. Egypt má vozy u <i>brodu</i> a pěchotu
v <i>Kádeši</i>, zálohu drží na <i>západním břehu</i> řeky Orontes. Chetité mají
vozy ve <i>městě</i>, pěchotu v <i>posvátném háji</i> a na stole vyloženy dvě
karty reakcí, <i>Zteč u brodu</i> a <i>Noční přesun</i> přes vádí.</p>
<div class="figwrap measure">
  <div class="fig">obr. 1 — brod</div>
  <p>Egyptský hráč musí nejprve ohlásit, kterou kartu rozkazu hraje, a teprve
  potom smí pohnout vozy. Pokud ohlásí pohyb a chetitský hráč odkryje kartu
  reakce, pohyb se přesto provede, ale boj se v tomto kole nevyhodnocuje. Tohle
  pořadí je důležité a hráči na ně často zapomínají, protože karta reakce leží
  na stole celé kolo a nic nenasvědčuje tomu, že se chystá. Egyptský hráč proto
  ohlašuje rozkaz nahlas a čeká, zda soupeř zareaguje, a teprve potom sáhne na
  figurky u brodu.</p>
</div>
<div class="exrow measure">
  <div class="exsteps">
    <p class="step">1.Egypt zahraje kartu <i>Zteč</i> a chce vést boj u brodu
    přes Orontes, kde stojí chetitská pěchota ze svatého háje.</p>
    <p class="step">2.Chetité odkryjí kartu reakce <i>Zteč u brodu</i>, a zabrání
    tak odstranění své pěchoty. Útok je zmařen a karta se odkládá na balíček.</p>
  </div>
  <div class="excard">
    <div class="cardname">Zteč u brodu</div>
    <div class="cardtext">Použij, když má být odstraněna tvá pěchota u brodu.
    Tuto pěchotu nelze v tomto kole odstranit.</div>
  </div>
</div>
<div class="map measure">
  <span class="lbl" style="left:4mm;top:4mm">KÁDEŠ</span>
  <span class="lbl" style="left:4mm;top:4mm">KÁDEŠ</span>
  <span class="lbl" style="left:38mm;top:15mm">ORONTES</span>
  <span class="lbl" style="left:38mm;top:15mm">ORONTES</span>
</div>
<div class="measure page-break">
<h2>Zteče a ústupy</h2>
<p>Zteč se ohlašuje před pohybem a vyhodnocuje se po něm. Ohlášenou zteč nelze
vzít zpět ani tehdy, když soupeř odkryje kartu reakce, a vozy, které se do zteče
zapojily, se v témž kole už nepohnou. Hráči si na to zvykají pomalu, protože
v prvním kole se zteč skoro vždy vyplatí a teprve později se ukáže, že vozy
stojící v otevřeném terénu jsou snadný cíl.</p>
<p>Ústup se provádí vždy o jedno pole, a to směrem od útočníka. Pokud takové
pole neexistuje, nebo je obsazené nepřátelskou jednotkou, ustupující jednotka se
místo toho odstraní z plánu. Pěchota u brodu ustupuje přes řeku jen tehdy, má-li
na druhém břehu vlastní jednotku; jinak padá.</p>
<!-- a word broken over the line end, which is what a justified rulebook does on
     nearly every paragraph. The break is forced so the fixture is deterministic;
     what lands in the PDF is a line ending in a hyphen and a line carrying the
     word on, exactly as the publisher's file has it. -->
<p>Zásobování se vyhodnocuje od domovského území k nejvzdálenější jednotce.
Řetězec přerušuje jen nepřátelská armáda, a to i tehdy, stojí-li na poli sama;
vaše zásobo-<br>vaná jednotka pak zůstává bez podpory až do začátku dalšího
kola.</p>
</div>
`;

/* A long one, to see what a real rulebook costs: how long the import takes,
   how big the stored record is, and how fast a page turns. */
function BIG() {
  let out = '<h1>Velká pravidla</h1>';
  for (let i = 1; i <= 24; i++) {
    out += '<h2' + (i > 1 ? ' class="page-break"' : '') + '>Kapitola ' + i
      + ' — přízně a poušť</h2>';
    for (let j = 0; j < 4; j++)
      out += '<p>Každý hráč vede karavanu přes poušť a platí clo u oázy. Vítězem je ten, '
        + 'kdo má nejvíc bodů na konci hry. Odstavec ' + i + '.' + j + ' se opakuje, aby bylo '
        + 'co indexovat, a obsahuje slova s háčky: přísun, žetony, políčka, zaokrouhleno, '
        + 'velbloudů, vyhodnocení.</p>';
  }
  return out;
}

(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const pg = await b.newPage();
  const files = [['caravans_rules_en.pdf', EN], ['karavany_pravidla_cz.pdf', CS],
    ['qadesh_two_column_en.pdf', TWO], ['qadesh_uzka_mezera_cz.pdf', TIGHT],
    ['qadesh_priklady_cz.pdf', EXAMPLES], ['velka_pravidla_cz.pdf', BIG()]];
  for (const [name, body] of files) {
    await pg.setContent(`<!doctype html><meta charset="utf-8"><style>${base}</style><body>${body}</body>`);
    await pg.emulateMedia({ media: 'print' });
    await pg.pdf({ path: path.join(OUT, name), format: 'A4', printBackground: true });
    console.log('wrote', name);
  }
  await b.close();
})();
