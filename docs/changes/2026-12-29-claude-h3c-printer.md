## Changelog

### 2026-12-29 The Bambu Lab H3C with its own slots

- The H3C has a card of its own in the choice of printers. Before, it was under "Another printer".
- The program knows that it has nine tools, each with a slot of its own, and that the tool of slot 8 takes only thick TPU as the printer comes. "Load these filaments", "What is loaded" and the list of slots name slots 1 to 7 and 9. Before, it was treated like a printer with one AMS of four slots, so eight colors were called too many.
- Hours and grams for it: a change of color now counts as a change of tool, about 7 s and a little on the prime tower, and no longer as a full flush. Two hours were shown as twenty before. The layers of a sliced file no longer say 43 s for each change either.
- With two printers, each takes as many filaments as it has room for.
- What is known of the printer, each with its source: `docs/H3C_FACTS.md`. No size of the cookie standard changes. Files for other printers stay the same.

## Test results

### 2026-12-29 Bambu Lab H3C

- Tests of the catalog, the slots, what is loaded and the sharing over two printers passed, with cases for the H3C. TypeScript, and ESLint on the changed files, passed.
- Sliced with the installed Bambu Studio 02.09.02.65 on its command line, made-up blocks (`tools/bambu/nine-tools.ts`): 1, 2, 4, 8, 9 and 10 colors, a 0.2 mm nozzle, a part of 320 mm, and parts one after another on one plate; for the P3C 1, 2 and 4 colors. All files were taken; nothing was flushed, and the tower stayed on plates printed by layer. Hours by us are 0 to 15 % over the slicer's, and 24 % over for parts one after another with purge pieces.
- NOT TESTED: no print, and no H3C was connected.
