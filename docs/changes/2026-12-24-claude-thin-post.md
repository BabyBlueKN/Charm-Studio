## Changelog

### A thin post beside a tip that may stay soft (W-70e)

- "Tip may stay soft" in the layers of a split figure has a button, "Add a thin post", with about how many minutes and grams it takes. The post is as tall as its part, prints in the filament of the tip and gives each small layer time to cool.
- It stands beside its part in every print order, and follows when the part turns, changes size or is taken off. "Remove" takes it away. It is never part of the design.
- Where a post would not help, or the plate has no room for it, one line says so in place of the button.
- Files without a post are the same as before. Not tested in print.

## Test results

### W-70e, 2026-12-24 (branch `claude/thin-post`)

- Sliced with Bambu Studio 02.09.02.65 (`tools/bambu/even-check.ts --tips [--colours] --post`), nothing printed. Needle of 30 mm with a low cone: shortest layer 1.7 to 5.5 s, 87 to 10 of 145 layers too short, 21 to 27 min, 2.7 to 4.3 g. Three painted parts all together: 1.6 to 5.5 s, 152 to 158 min, 38.4 to 40.0 g. One after another with the post beside the needle: the needle is no longer named, 91 to 34 of 285 too short, 61 to 68 min; the cone needs a post of its own.
- 34 projects without a post (a painted design, plain shapes and two real figures in every order, A1 and X2D) have the same contents as with the code before.
- `packages/bambu3mf/test/post.test.ts` (8 tests) and `apps/web/e2e/print-post.spec.ts` (3 tests: button, cost, plate, file in every order, Remove; axe, 768 to 1440 px, Verdana, letters 125 %, both themes). The other specs of the Print page pass (`print-tab`, `-look`, `-orders`, `-order`, `-even`, `-settings`, `-layers`: 32 tests). Typecheck, ESLint and 283 unit tests of the Print page and its packages pass.
