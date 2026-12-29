## Changelog

### 2026-12-29 - American spelling on every page (W-82)

- All texts of the app use American spelling: color, center, gray, millimeters, catalog, license.
- Nothing saved changes. A filament of one's own without a color name is found in designs saved before too. A filament list with the old heading "Colour" is read as before; and keeps its heading; a new one has the heading "Color".
- `node tools/spelling.mjs` lists British words in shown texts, and `--write` puts them right. Names in the code stay as they are, because saved files use some of them.

## Test results

### 2026-12-29 - American spelling (W-82)

- `tools/spelling.mjs` finds no British word in a shown text any more. It changed 961 texts, tests among them, and a few were changed by hand.
- `tools/spelling.test.ts` (3, new): what people read is changed; keys, kinds, class names, test ids, files, shaders and the settings of Bambu Studio are left alone.
- Type check, lint and change notes: clean. Unit tests of the app and of the packages that hold texts: 3108 passed; two that waited for the old words were put right and passed when repeated, with the inventory (213 together).
- Browser tests: on GitHub, with the whole suite. Their words were changed by the same tool.
