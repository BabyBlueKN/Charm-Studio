## Changelog

### The thin-letter warning ignores sharp corners

- Thick letters no longer get "very thin" warnings for their sharp corners. A thin part of a letter now counts only when it reaches at least the minimum stroke width away from thick material, or joins two thick parts. Before, every corner sharper than about 84° counted, so DejaVu Sans and Grandstander were warned about at every size.
- New: `cornerTips` (`packages/contours`), used for text only. The check for pictures, the thickening itself and the minimum stroke (0.5 mm) are unchanged.

## Test results

### Thin-letter check, 2026-12-15

- `packages/typography/test/bundledFonts.test.ts`: all ten fonts at 8, 10 and 14 mm capitals with "Chúc mừng Mia": only Bút Lụa, which has real hairlines, is warned about. At 2 mm every font still is.
- `packages/contours/test/cornerTips.test.ts`: corners of a thick triangle are tips; a needle, a short hairline between two thick parts (also inside one closed letter), a thin tail and a stroke thin all over are not.
- Measured on "Bánh quy Mia" at 10 mm: the pieces flagged in DejaVu Sans and Grandstander ended within 0.35 mm of thick material.
- Not tested: printed letters.
