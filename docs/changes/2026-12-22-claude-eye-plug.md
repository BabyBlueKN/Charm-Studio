## Changelog

### 2026-12-22 - Eyes and mouths get a rounded plug behind them (CX-43)

- **An eye or a mouth that is split off with the automatic connector now narrows to a rounded plug** (owner, 2026-12-21). From its outline at the surface it goes in at 45 degrees or steeper to a rounder outline about 70 % as wide, then straight back 1.5 mm to a flat end. By the estimate it prints face up on that end without support.
- The hole in the body follows it, 0.4 mm deeper and 0.15 mm wider all round, for glue. Only along the edge at the surface do the two touch, so no gap shows.
- Where there is less room behind it the plug is wider (80, then 88 %) or shorter (1 mm); where there is still none, the eye gets the slanted edge it had before. Eyes take no pegs, as before.
- **Splits kept before come out the same.** New ones are kept with cleanup 6; one kept with 4 or 5 gets its slanted edge again. A version from before refuses cleanup 6 instead of cutting something else.
- The idea of a smaller, rounder plug was seen in KitCut, which is not open source: this is our own code, and none of its code is used.
- **Plug width and depth can be set** in Split it for me, for all eyes and mouths of the plan: 50 to 90 % of the outline, 0.8 to 4 mm deep. Kept with the model. Where the chosen plug finds no room, wider and shorter ones are tried as before.
- **Split it for me keeps the eyes and the mouth** right after the limbs when there are more parts than allowed; larger patches of colour took their places before. A part whose colour area comes off afterwards, such as a tail with its underside, keeps its name.
- Known: an open mouth with a jaw around it, and thin soles with toes, find no room for a plug or a slanted edge and get no connector: they are glued on. A narrower plug was tried and taken out: it took parts of the jaw and the foot along.
- Known: one split off by hand gets the usual plug, without these controls. The app still calls the connector "Tapered seat". See inside does not draw it (CX-44b).

## Test results

### 2026-12-22 - CX-43, Windows, Node and Chrome

- PASS - types and lint.
- PASS - `inlayPlug.test.ts` (new): eyes 6 to 18 mm wide, an oval and a cornered one on a ball: sound parts, no support by the estimate, straight out with nothing in the way, no peg; the hole deeper and wider, with no film of the body left in it; shorter plug and then the slanted edge on thin plates.
- PASS - `inlay.test.ts` unchanged, `recipe.test.ts` (one new), `worker.planned.test.ts`, `worker.plan.test.ts`.
- Compared: four eyes cut without a plug give the same bytes as the code before this change.
- PASS - Chrome: the eyes of a made-up figure split off with a plug 60 % wide and 2 mm deep, and the model opened again as it was cut.
- PASS - Chrome, the owner's two real models (private, not in the repository), Split it for me: 11 and 12 parts, a plug behind all four eyes. One eye of each got none at first, for a tooth of three points in its outline; now tested.
- Changed: `clean-split.spec.ts` expected an eye of over 200 mm3, cut straight back with all of its outline; with the narrower plug it is 171.
- NOT RUN: slicing and printing. The fit of the plug is NOT TESTED in print.
