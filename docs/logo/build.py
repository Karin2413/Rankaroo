"""Builds the Rankaroo logo files from the master symbol and the game's display font.

Needs fonttools + brotli (pip install fonttools brotli). Run from this folder: python build.py
"""
import io
import re
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).parent
FONT = ROOT / '../../node_modules/@fontsource-variable/sofia-sans-extra-condensed/files/sofia-sans-extra-condensed-latin-wght-normal.woff2'
OUT = ROOT / 'final'
NAVY, YELLOW, WHITE = '#001F5F', '#FFD400', '#FFFFFF'

# The same weight as the game's headings, so the logo and the screens match.
font = TTFont(FONT)
font = instantiateVariableFont(font, {'wght': 800})
buf = io.BytesIO(); font.flavor = None; font.save(buf); font = TTFont(io.BytesIO(buf.getvalue()))
glyphs, cmap, upm = font.getGlyphSet(), font.getBestCmap(), font['head'].unitsPerEm
cap = font['OS/2'].sCapHeight


def wordmark(text, cap_px, tracking=0.02):
    """Outlined letters: a single path whose capitals are cap_px tall, top-left at (0, 0)."""
    scale = cap_px / cap
    pen = SVGPathPen(glyphs)
    x = 0.0
    for ch in text:
        name = cmap[ord(ch)]
        glyphs[name].draw(TransformPen(pen, (scale, 0, 0, -scale, x, cap_px)))
        x += glyphs[name].width * scale + tracking * cap_px
    width = x - tracking * cap_px
    # Round coordinates to keep the file small.
    d = re.sub(r'-?\d+\.\d+', lambda m: f'{float(m.group()):.1f}'.rstrip('0').rstrip('.'), pen.getCommands())
    return d, width


symbol_src = (OUT / 'rankaroo-symbol.svg').read_text()
SYMBOL = symbol_src[symbol_src.index('<g'):symbol_src.rindex('</g>') + 4]
small_src = (OUT / 'rankaroo-symbol-small.svg').read_text()
SMALL = small_src[small_src.index('<g'):small_src.rindex('</g>') + 4]


def colour(group, pouch, joey):
    """Pouch and runners-up in one colour; the winner (the joey) in another."""
    parts = re.findall(r'<path[^>]*/>', group)
    head = group[:group.index('>') + 1]
    # Order in the master: pouch, 2nd bar, 3rd bar, joey bar, left ear, right ear.
    fills = [pouch, pouch, pouch, joey, joey, joey] if len(parts) == 6 else [pouch, joey, joey, joey]
    return head + ''.join(p.replace('<path', f'<path fill="{f}"', 1) for p, f in zip(parts, fills)) + '</g>'


def svg(w, h, body, title='Rankaroo', bg=None):
    rect = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:g} {h:g}"><title>{title}</title>{rect}{body}</svg>\n'


CAP = 132  # capital height in the horizontal lockup (symbol is 256)
word, word_w = wordmark('RANKAROO', CAP)
GAP = 36

def horizontal(sym, word_fill, bg=None):
    w = 256 + GAP + word_w
    y = (256 - CAP) / 2 + 6  # line the letters up with the pouch, a touch below the optical centre of the ears
    return svg(round(w, 1), 256, f'{sym}<path fill="{word_fill}" transform="translate({256 + GAP} {y:.1f})" d="{word}"/>', bg=bg)


SCAP = 110
sword, sword_w = wordmark('RANKAROO', SCAP)
def stacked(sym, word_fill, bg=None):
    w = max(256, sword_w) + 40
    h = 256 + 24 + SCAP + 20
    body = f'<g transform="translate({(w - 256) / 2:.1f} 0)">{sym}</g><path fill="{word_fill}" transform="translate({(w - sword_w) / 2:.1f} {256 + 24})" d="{sword}"/>'
    return svg(round(w, 1), h, body, bg=bg)


black = lambda g: g  # master paths have no fill: they render black
files = {
    # One colour
    'rankaroo-symbol.svg': svg(256, 256, SYMBOL),
    'rankaroo-horizontal.svg': horizontal(SYMBOL, '#000'),
    'rankaroo-stacked.svg': stacked(SYMBOL, '#000'),
    'rankaroo-wordmark.svg': svg(round(word_w, 1), CAP, f'<path d="{word}"/>'),
    # Brand colours on the navy stage (the main version)
    'rankaroo-symbol-color.svg': svg(256, 256, colour(SYMBOL, YELLOW, WHITE)),
    'rankaroo-horizontal-color.svg': horizontal(colour(SYMBOL, YELLOW, WHITE), WHITE),
    'rankaroo-stacked-color.svg': stacked(colour(SYMBOL, YELLOW, WHITE), WHITE),
    # Navy on light backgrounds
    'rankaroo-horizontal-navy.svg': horizontal(colour(SYMBOL, NAVY, NAVY), NAVY),
    # White, for photos and coloured backgrounds
    'rankaroo-horizontal-white.svg': horizontal(colour(SYMBOL, WHITE, WHITE), WHITE),
    'rankaroo-symbol-small-color.svg': svg(256, 256, colour(SMALL, YELLOW, WHITE)),
    'rankaroo-symbol-white.svg': svg(256, 256, colour(SYMBOL, WHITE, WHITE)),
    # App icon: navy tile, small cut for the favicon
    'rankaroo-app-icon.svg': svg(256, 256, f'<g transform="translate(26 30) scale(0.8)">{colour(SYMBOL, YELLOW, WHITE)}</g>', bg=NAVY),
    'rankaroo-favicon.svg': svg(256, 256, f'<g transform="translate(13 16) scale(0.9)">{colour(SMALL, YELLOW, WHITE)}</g>', bg=NAVY),
}
for name, content in files.items():
    (OUT / name).write_text(content, encoding='utf-8')
print('wordmark width', round(word_w), '· wrote', len(files), 'files')
