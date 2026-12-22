## Changelog

### 2026-12-22 - Eyes and mouths get a rounded plug behind them (CX-43)

- **An eye or a mouth that is split off with the automatic connector now narrows to a rounded plug** (owner, 2026-12-21). From its outline at the surface it goes in at 45 degrees or steeper to a rounder outline about 70 % as wide, then straight back 1.5 mm to a flat end. By the estimate it prints face up on that end without support.
- The hole in the body follows it, 0.4 mm deeper and 0.15 mm wider all round, for glue. Only along the edge at the surface do the two touch, so no gap shows.
- Where there is less room behind it the plug is wider (80, then 88 %) or shorter (1 mm); where there is still none, the eye gets the slanted edge it had before. Eyes take no pegs, as before.
- **Splits kept before come out the same.** New ones are kept with cleanup 6; one kept with 4 or 5 gets its slanted edge again. A version from before refuses cleanup 6 instead of cutting something else.
- The idea of a smaller, rounder plug was seen in KitCut, which is not open source: this is our own code, and none of its code is used.
- Known: the size of the plug cannot be set by hand yet, and the app still calls the connector "Tapered seat". See inside does not draw it (CX-44b).

## Test results

### 2026-12-22 - CX-43, Windows, Node and Chrome

- PASS - types and lint.
- PASS - `inlayPlug.test.ts` (new): eyes 6 to 18 mm wide, an oval and a cornered one on a ball: sound parts, no support by the estimate, straight out with nothing in the way, no peg; the hole deeper and wider, with no film of the body left in it; shorter plug and then the slanted edge on thin plates.
- PASS - `inlay.test.ts` unchanged, `recipe.test.ts` (one new), `worker.planned.test.ts`, `worker.plan.test.ts`.
- Compared: four eyes cut without a plug give the same bytes as the code before this change.
- PASS - Chrome: the eyes of a made-up figure split off, and the model opened again as it was cut.
- NOT RUN: slicing and printing. The fit of the plug is NOT TESTED in print.
