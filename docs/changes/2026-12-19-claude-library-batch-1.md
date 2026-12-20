## Changelog

### 2026-12-19 Ready-made library: 40 more cute shapes (W-28)

- 40 new shapes, drawn by ChatGPT's image model through Codex account 1 (`tools/library/generate.mjs`) and traced with the picture import steps (`tools/library/build.mjs`). They cover:
  - holidays: Christmas, winter, Easter, Valentine's Day, St Patrick's Day and friendly Halloween;
  - the first 21 animals.
- **Library size:** 42 of 92 shapes.
- All are drawn in the cute style for babies and young children. The lead checked each one by eye on a contact sheet. Holly is the weakest drawing but is still recognisable.
- The welcome screen shows a hand-picked mix first (bunny, pumpkin, Christmas tree, teddy bear, butterfly, snowman, heart, dinosaur) instead of the first eight in list order.
- `generate.mjs` takes `--max-five` and `--max-week` usage caps, so account 1 runs under its 70 % and 60 % caps.

## Test results

### 2026-12-19 Library batch 1, Chrome

- **Tracing:** every shape traces to one outline at about 75 mm on its longest side. Lines below the standard's minimum were thickened automatically: snowflake 2.01 mm², lamb 0.62 mm², crab 0.14 mm². The ornament's thin fill lines are flat and its outline is raised, as the importer notes.
- `cookieLibrary.test.ts` passed (3). It checks that every listed shape ships as a millimetre SVG within the library size.
- `cookie.spec.ts` library test passed. `simple-welcome.spec.ts` and `save-extras.spec.ts`: 8 passed.
- **Time from click to stamp and cutter in 3D** (target under 10 s): fish 3.4 s, bunny face 2.7 s, owl 3.2 s, snowflake 5.0 s, teddy bear 3.3 s, giraffe 3.8 s, lamb 4.3 s, Christmas tree 3.2 s.
- **NOT RUN:** printing or baking any of the new shapes.
