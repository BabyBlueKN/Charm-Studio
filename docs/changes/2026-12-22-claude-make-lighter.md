## Changelog

### 2026-12-22 - Make lighter: fewer triangles before a cut (CX-45d)

- **New "Make lighter" in the 3D Splitter, beside Enhance.** It joins triangles that lie flat together, for the whole model before any cut. It says how many triangles there were and are, and the farthest the surface moved, as measured. One step to undo. Once the model is cut or has a flat base it is greyed out with the reason; it is made once per model, as the surface would move further each time.
- **The shape stays.** The surface and the edges of colours may move 0.02 mm at most (`splitterDefaults.lighten.moveMm`). This is measured at points on both surfaces, not taken from the library. Where a few places move too far or are not sound, the triangles around them are left as they are and it is tried again; only then is half and a quarter of the tolerance tried. That 0.02 mm does not show in a print is an estimate: NOT TESTED in print.
- **The colours stay.** Only triangles of one colour are joined. A triangle with several colours painted on it stays as it is, and a speck stays a speck. Light and shade within one colour can become a little flatter.
- **It refuses, and changes nothing,** unless the result is a closed, sound model with no new fault, as many shells, and every colour at its area; and when the colours cannot be read, or under 5 % of the triangles would go.
- **Saved splits.** A new step, `lighten`, which older builds refuse as a whole. It keeps which triangles were left alone and a print of the result: made again it must give exactly that, or it is refused and the steps after it wait. The `lighter` field of the trial taken out in CX-35b stays refused.
- `asOriginal()` is not used here, on purpose: it wipes the numbers that keep colours apart. With one number for each colour `simplify` takes away as much (249,000 to 18,736 triangles, against 18,604).
- Limits: colours in a picture are looked for at up to 45 places on a triangle, so a finer detail on a large triangle can be missed. Movement is measured at points and middles, not everywhere. A new version of the cutting library may give another result; a saved step then says so.

## Test results

### 2026-12-22 - CX-45d, Windows, Chrome

**UNFINISHED: work paused on 2026-12-22 to move the project to another computer.** The first version (results further down, on b4227e87) refused dense real figures: one bad place cost the whole model. The version after it (2550642e, with main merged in) leaves such places alone.

- Not run to the end on 2550642e: the full test suite, lint, the build and the Chrome tests; they were stopped for the move. Types pass.
- `lighten.test.ts` has three new tests, each seen passing when run by itself; the whole file was last run (9 tests, passed) before the latest changes. New: hairs thinner than the tolerance, a speck smaller than the tolerance on a border of two colours (fails without the fix), and nothing to gain said at once.
- Measured in the app in Chrome, 150 mm tall, at 0.02 mm, on six dense painted figures that are not in the repository (525,850 to 1,109,400 triangles): 29 to 38 % fewer triangles, 0.020 mm at most, in 38 to 58 s, and 81 s for the largest. The aim of half the triangles is not reached at 0.02 mm. In Node with nearly the same colours: 40 to 52 % at 0.03 mm; 29 to 61 % at 0.05 mm, where some fall back to half of it.

Results of the first version, all on b4227e87, with main (CX-44) merged in. Self-tested, not independently reviewed. Other sessions were running tests on the same machine.

- PASS - `npm run typecheck`, `npm run build`, `npm run lint` (0 errors; 6 warnings, all in `docs/research/charm-split-studio/experiments/e6-slice.ts`, not part of this change).
- FAIL under load, PASS alone - `npm test -- --maxWorkers=5`, beside the Chrome run: 1765 passed, 8 skipped, 2 failed, both over their time limit and in cutter code this change does not touch. Run again alone, both pass:
  - `cutter.test.ts` "any gap between two pieces...": 152 s against a limit of 120 s; alone 58 s.
  - `duolock.test.ts` "goat: one closed body...": 68 s against a limit of 60 s; alone 20 s.
- PASS - Chrome `model-split clean-split a11y`, two workers: 51 tests, 11.4 min. New: a dense ring with a picture on it is made lighter and keeps its red and blue sides, comes out the same when opened again, is greyed out with the reason once made lighter and once cut, and is there again after undo.
- PASS - `packages/mesh/test/lighten.test.ts`: 9 tests. The three findings of CX-35b are among them:
  - Bodies overlapping: a ball in a socket of the same surface, and a ball split by three colours afterwards; no parts overlap.
  - A step on other triangles: the same again gives the same mesh and print; other paint, or none, gives another print. The worker refuses a saved step whose print differs (`worker.test.ts`).
  - A speck as a large patch: one red triangle on a white box keeps its area.
- Measured, `CHARM_MEMORY=1` `worker.memory.test.ts` (made here, not an owner's model), in Node: a painted figure of 697,356 triangles became 56,934 in 32 s and moved 0.0123 mm at most. The shares of its six colours are the same to four decimals. The library held 362 MiB. Too large to split by colour before, it was then split into 6 parts with 714 MiB held.
- A ball of 319,224 triangles became 24,878 in 9 s and moved 0.0114 mm at most.
- NOT RUN: slicing, printing, an owner's model, a large figure in Chrome.
