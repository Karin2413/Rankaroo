# Rankaroo logo: usage guide

**The idea:** a kangaroo pouch holds a three-bar ranking, and the winner in the middle is a joey peeking out. One mark says both "kangaroo" and "ranking".

![Rankaroo on the navy stage](final/png/rankaroo-on-navy.png)

## Versions

| Use | File |
|---|---|
| **Main logo, on the navy stage** | `final/rankaroo-horizontal-color.svg` (stacked: `final/rankaroo-stacked-color.svg`) |
| Symbol only, on navy | `final/rankaroo-symbol-color.svg` |
| On white or light backgrounds | `final/rankaroo-horizontal-navy.svg` |
| On photos or strong colours | `final/rankaroo-horizontal-white.svg`, `final/rankaroo-symbol-white.svg` |
| One colour (print, stamps, fax) | `final/rankaroo-horizontal.svg`, `final/rankaroo-symbol.svg` (black) |
| App icon (iOS, Android, PWA) | `final/rankaroo-app-icon.svg` → `final/web/icon-*.png`, `apple-touch-icon.png`, `maskable-512.png` |
| Favicon (browser tab) | `final/rankaroo-favicon.svg` → `final/web/favicon.svg`, `favicon.ico`, `favicon-16/32/48.png` |
| Wordmark only | `final/rankaroo-wordmark.svg` |

**Small sizes:** below 32px, always use the small cut (`final/rankaroo-symbol-small.svg` or the favicon files). It keeps the pouch and the joey and drops the two side bars, which blur together at that size.

## Colours

| | HEX | RGB | Use |
|---|---|---|---|
| Stage navy | `#001F5F` | 0 31 95 | Background, app-icon tile, logo on light backgrounds |
| Pouch yellow | `#FFD400` | 255 212 0 | Pouch and runners-up bars |
| Winner white | `#FFFFFF` | 255 255 255 | The joey, the wordmark |

On navy, yellow has a contrast ratio of 10.8:1 and white 15.4:1. Navy on white is 15.4:1. **Never put the yellow version on white or light grey** (1.4:1). Use the navy version there.

## Type

The wordmark is set in **Sofia Sans Extra Condensed** at weight 800, the same font as the game's headings. The letters are outlined in the SVG files, so they never depend on the font being installed. The font is under the SIL Open Font License, which allows its use in logos.

## Clear space and minimum size

- **Clear space:** keep a margin around the logo at least as wide as the joey bar, about one ninth of the symbol's height. Nothing else goes inside it.
- **Minimum sizes:**
  - horizontal logo: 120px wide on screen, 30mm in print;
  - full symbol: 32px;
  - small cut: 16px.

## Don't

- Don't recolour the joey to match the pouch in the colour version. The white joey is the winner.
- Don't add a red outline, shadow, gradient or glow. The game's red outlined headings are for headings, not the logo.
- Don't stretch, rotate, or rearrange the bars. First place stays in the middle and is the tallest.
- Don't retype "RANKAROO" in another font, or change the spacing between the symbol and the word.
- Don't put the colour version on busy photos; use the white version.

## Rebuilding

`docs/logo/build.py` regenerates every SVG from the two masters (`final/rankaroo-symbol.svg` and `final/rankaroo-symbol-small.svg`) and the game font. To run it:

```powershell
python -m pip install fonttools brotli
```

```powershell
python docs/logo/build.py
```

## Before using it commercially

This logo has not been through a trademark search. Before printing merchandise or registering the name, run one in the trademark databases for your countries, plus a reverse image search for similar marks.
