## Changelog

### 2026-12-31 - American spelling in every text (W-82)

- All texts of the app use American spelling: color, center, gray, millimeters, catalog, license, canceled.
- Nothing saved changes. A filament without a color name is found in designs saved before too. A filament list with the old heading `Colour` is read as before and keeps its heading; a new list has the heading "Color".
- `node tools/spelling.mjs` lists British words in shown texts and in change notes from this day on, and `--write` puts them right. It is part of `npm run lint` now, so they do not come back. Names in the code, saved keys, CSS names and ids stay as they are.

## Test results

### 2026-12-31 - American spelling (W-82)

- `tools/spelling.mjs` changed about 1150 texts, those of tests among them; a few were changed by hand. It finds none any more.
- `tools/spelling.test.ts`: what people read is changed; keys, kinds, class names, test ids, files, shaders, the settings of Bambu Studio and names between backticks in a change note are left alone.
- Browser tests of the inventory, painting, filaments, colors and "Do it all for me": 47 of 47 on this computer.
- A filament saved as `Unnamed colour` is found again, and a list with the heading `Colour` keeps it: one test each.
