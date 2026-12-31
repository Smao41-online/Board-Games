#!/usr/bin/env python3
"""The test rulebooks that Chromium cannot make.

Run after make-rulebooks.js, which writes the ordinary ones:

    pip install pikepdf
    node test/make-rulebooks.js && python3 test/make-rulebooks.py

Three kinds, and each one catches something the others do not.

1. Compressed object streams. Every rulebook that came out of InDesign hides
   its page tree in an /ObjStm; a reader that does not expand them sees zero
   pages.

2. A custom glyph-name encoding with no /ToUnicode. This is the one that
   reproduces the bug the user reported: a Chromium-made PDF always carries a
   clean /ToUnicode, so it can never show the failure. A real Czech rulebook
   usually cannot — its font is subset with a /Differences encoding, and a
   reader that knows only WinAnsi turns "Vítězové pouště" into "Vítìzové
   pou¹tì". PDF.js resolves the glyph names, which is the whole reason it is
   in this app.

3. A scan: one image, no text layer at all. The pages must still draw and the
   app must say plainly that there is nothing to search.

4. A trimmed page. A publisher sets a rulebook with bleed and then trims it, so
   the box the page is drawn from does not start at (0, 0) — Armádní generál's
   starts at (29.17, 29.17). PDF.js draws from that corner but goes on
   reporting text positions in the untrimmed space, so an overlay built from
   them sits 29 points up and to the right of the words: a search hit marks the
   wrong line and a tap lands on the wrong paragraph. Nothing a browser prints
   is ever trimmed, so no generated rulebook could show this.
"""
import pathlib
import sys
import zlib

import pikepdf
from pikepdf import Array, Dictionary, Name, Pdf

OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else
                   pathlib.Path(__file__).parent / 'pdfs')
OUT.mkdir(parents=True, exist_ok=True)


# ---------------------------------------------------------------- 1. /ObjStm
def object_streams():
    for src, dst in (('karavany_pravidla_cz.pdf', 'karavany_objstm_cz.pdf'),
                     ('qadesh_two_column_en.pdf', 'qadesh_objstm_en.pdf')):
        s = OUT / src
        if not s.exists():
            print('skip', src, '— run make-rulebooks.js first')
            continue
        pikepdf.open(s).save(OUT / dst,
                             object_stream_mode=pikepdf.ObjectStreamMode.generate)
        print('wrote', dst)


# ------------------------------------------- 2. custom encoding, no ToUnicode
NAME2CH = {
    'aacute': 'á', 'ccaron': 'č', 'dcaron': 'ď', 'eacute': 'é', 'ecaron': 'ě',
    'iacute': 'í', 'ncaron': 'ň', 'oacute': 'ó', 'rcaron': 'ř', 'scaron': 'š',
    'tcaron': 'ť', 'uacute': 'ú', 'uring': 'ů', 'yacute': 'ý', 'zcaron': 'ž',
    'Aacute': 'Á', 'Ccaron': 'Č', 'Eacute': 'É', 'Ecaron': 'Ě', 'Iacute': 'Í',
    'Rcaron': 'Ř', 'Scaron': 'Š', 'Uacute': 'Ú', 'Yacute': 'Ý', 'Zcaron': 'Ž',
    'endash': '–', 'emdash': '—',
}
# the codes a Czech subset tends to use — deliberately not WinAnsi
GLYPH = {
    0xA9: 'Scaron', 0xAE: 'Zcaron', 0xB9: 'scaron', 0xBB: 'tcaron',
    0xBE: 'zcaron', 0xC1: 'Aacute', 0xC8: 'Ccaron', 0xC9: 'Eacute',
    0xCC: 'Ecaron', 0xCD: 'Iacute', 0xD8: 'Rcaron', 0xDA: 'Uacute',
    0xDD: 'Yacute', 0xE1: 'aacute', 0xE8: 'ccaron', 0xE9: 'eacute',
    0xEC: 'ecaron', 0xED: 'iacute', 0xEF: 'dcaron', 0xF2: 'ncaron',
    0xF3: 'oacute', 0xF8: 'rcaron', 0xF9: 'uring', 0xFA: 'uacute',
    0xFD: 'yacute', 0x96: 'endash', 0x97: 'emdash',
}
TO_CODE = {NAME2CH[n]: c for c, n in GLYPH.items()}

LINES = [
    (26, 'F2', 'Vítězové pouště'),
    (0, None, ''),
    (15, 'F2', 'Příprava hry'),
    (11, 'F1', 'Rozmístěte žetony surovin na políčka oázy. Každý hráč'),
    (11, 'F1', 'obdrží tři velbloudy, dvě mince a jednu kartu přízně.'),
    (11, 'F1', 'Nejmladší hráč začíná a bere si ukazatel kompasu.'),
    (0, None, ''),
    (15, 'F2', 'Průběh tahu'),
    (11, 'F1', 'Ve svém tahu provedeš dvě akce: pohyb, naložení soli,'),
    (11, 'F1', 'prodej ve městě nebo odpočinek u studně. Při vstupu'),
    (11, 'F1', 'do oázy zaplatíš clo jedné mince do banku.'),
    (0, None, ''),
    (15, 'F2', 'Konec hry a bodování'),
    (11, 'F1', 'Hra končí, jakmile se vyčerpá pátá destička poptávky.'),
    (11, 'F1', 'Vítězem je hráč s nejvíce body; při shodě vítězí ten,'),
    (11, 'F1', 'kdo má více zbývajících velbloudů v poušti.'),
    (11, 'F1', 'Příklad: šest velbloudů unese tři kostky soli, žádnou'),
    (11, 'F1', 'víc — i kdyby na solné pánvi leželo celé bohatství.'),
]


def encode(s):
    out = bytearray()
    for ch in s:
        out.append(TO_CODE.get(ch, ord(ch) if ord(ch) < 128 else 0x3F))
    return bytes(out)


def esc(b):
    return b.replace(b'\\', b'\\\\').replace(b'(', b'\\(').replace(b')', b'\\)')


def custom_encoding():
    pdf = Pdf.new()
    diffs = []
    for code in sorted(GLYPH):
        diffs += [code, Name('/' + GLYPH[code])]
    enc = pdf.make_indirect(Dictionary(Type=Name.Encoding, Differences=Array(diffs)))
    fonts = {}
    for key, base in (('F1', '/Helvetica'), ('F2', '/Helvetica-Bold')):
        fonts[key] = pdf.make_indirect(Dictionary(
            Type=Name.Font, Subtype=Name.Type1, BaseFont=Name(base), Encoding=enc))

    content = bytearray(b'BT\n')
    y = 760
    for size, fkey, text in LINES:
        if not text:
            y -= 10
            continue
        content += b'/%s %d Tf\n' % (fkey.encode(), size)
        content += b'1 0 0 1 60 %d Tm\n' % y
        content += b'(%s) Tj\n' % esc(encode(text))
        y -= int(size * 1.55)
    content += b'ET\n'

    page = pdf.add_blank_page(page_size=(595, 842))
    page.Contents = pdf.make_stream(bytes(content))
    page.Resources = Dictionary(Font=Dictionary(**fonts))
    pdf.save(OUT / 'vitezove_pousti_cz.pdf')
    print('wrote vitezove_pousti_cz.pdf')


# ------------------------------------------------------- 3. a scan, and a dud
def scan():
    w, h = 600, 850
    rows = bytearray()
    for y in range(h):
        for _ in range(w):
            rows.append(240 if (y // 40) % 3 else 90)
    pdf = Pdf.new()
    img = pdf.make_stream(zlib.compress(bytes(rows)))
    img.stream_dict = Dictionary(
        Type=Name.XObject, Subtype=Name.Image, Width=w, Height=h,
        ColorSpace=Name.DeviceGray, BitsPerComponent=8, Filter=Name.FlateDecode)
    page = pdf.add_blank_page(page_size=(595, 842))
    page.Resources = Dictionary(XObject=Dictionary(Im0=img))
    page.Contents = pdf.make_stream(b'q 595 0 0 842 0 0 cm /Im0 Do Q')
    pdf.save(OUT / 'scan_no_text.pdf')
    print('wrote scan_no_text.pdf')
    (OUT / 'not_a_pdf.pdf').write_bytes(b'This is plainly not a PDF at all.\n' * 20)
    print('wrote not_a_pdf.pdf')


# ------------------------------------------------------- 4. a trimmed page
TRIM = 29.17            # what Armádní generál's own crop box is inset by


def trimmed():
    src = OUT / 'qadesh_priklady_cz.pdf'
    if not src.exists():
        print('skip qadesh_orezany_cz.pdf — run make-rulebooks.js first')
        return
    pdf = pikepdf.open(src)
    for page in pdf.pages:
        box = [float(v) for v in page.MediaBox]
        page.CropBox = Array([box[0] + TRIM, box[1] + TRIM,
                              box[2] - TRIM, box[3] - TRIM])
    pdf.save(OUT / 'qadesh_orezany_cz.pdf')
    print('wrote qadesh_orezany_cz.pdf')


object_streams()
custom_encoding()
scan()
trimmed()
