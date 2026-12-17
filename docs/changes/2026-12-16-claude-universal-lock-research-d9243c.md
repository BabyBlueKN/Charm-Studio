## Changelog

### Study: a simpler lock between stamp and cutter
- Research only: the program, its defaults and the standard are unchanged. The study is in `docs/research/universal-locking-mechanism/`.
- It proposes two locks to test. The first is a bolt with a thumb slider on the hand's side of the cutter's rim, away from the blade. It runs in a slot closed at both ends, so it cannot be pulled out. Its nose reaches 3 mm into the opening, and it needs a 7 mm rim. The second keeps the turning lever, with two new shapes. The lever gets its own winged post in place of the split pin and the C clip. The stamp gets a one-piece springy jaw, glued into a shallow seat, in place of the receiver, its rail and the deep groove. Four parts for a set instead of ten.
- The owner's rule is now a pass or fail gate: an open lock leaves the cutter's opening completely free. An earlier proposal with springs in the cutter's rim broke it and is withdrawn, with its test plate.
- The thumb bolt replaces the flat bolt (two versions, kept as a record): the owner found that one very hard to open with a nail, dangerous so near the blade, and too short in the nose.
- The owner printed and tried the first thumb bolt and a hidden bolt. The thumb bolt worked but was easily pulled out by accident, so it was redrawn in two glued parts. After trying that on plate 6, the owner asked for a thinner button, a stronger click and bigger places to click into; the second version has them, with three strengths to choose from. The hidden bolt was nearly impossible to unlock and is dropped.
- The hidden bolt had the same nose but lay wholly under the rim, with a fin to pinch.
- Small test plates: two for the redrawn thumb bolt (X2D), one with both earlier bolts on one ring, one for the thumb bolt alone, one for each flat bolt, and a piece of cutter edge with three levers. The one with both earlier bolts and the first for the redrawn one have been tried.
- It also shows why the present lock cannot serve two stamps that share one cutter: its place depends on the artwork. The new lever keeps that limit; the bolts do not.

## Test results

### 2026-12-16 · Lock study (CAD and slicing; two test plates printed and tried by hand)
- Lever lock, CAD, rigid and nominal: lever, jaw, seat and shaped hole are valid single solids. On whole cutters (circle 75, goat 75, heart 50 mm) with the levers parked, 0 mm³ stands in the opening, and the stamp with its jaws passes in 26 places without overlap. The lever comes out at 225 degrees only, tried every 5 degrees.
- Flat bolt, CAD: 0 mm³ in the opening on circle 75, goat 75 and circle 40 mm with the bolts open, and no overlap while the stamp passes. Open, the bolt lies 0.70 mm behind the rim's edge.
- Placement on 84 outlines: the lever keeps the present lock's places, 73; the flat bolt found three places on all 84.
- Lever test plate sliced with the installed Bambu Studio, A1 0.4 mm, PLA Tough+: success, no warnings, 46 minutes and 10.99 g predicted.
- Flat bolt test plate, same slicer and settings: success, no warnings, 38 minutes and 13.6 g predicted. The toolpaths were looked at layer by layer: no overhang, the gap under the tab stays open.
- Solid flat bolt: same CAD checks on the same three cutters, all 0; three places on 83 of 84 (not the 40 mm star). Its test plate: success, no warnings, 38 minutes and 13.6 g predicted.
- Thumb bolt, CAD: on circle 75, goat 75 and circle 40 mm, 0 mm³ in the opening with the bolts open, no overlap shut, open or while the stamp passes; three places on 82 of 84 outlines (not the star and goat of 40 mm).
- Thumb bolt test plate, same slicer and settings: success, no warnings, 41 minutes and 15.1 g predicted. Toolpaths of one bolt and one place in the ring were looked at: no supports, two full lines in each wing.
- Hidden bolt, CAD: the same checks on the same three cutters, all 0; three places on 82 of 84 outlines (not the star and goat of 40 mm).
- Test plate with both bolts: success, no warnings, 52 minutes and 17.5 g predicted. Toolpaths of one hidden bolt and its place in the ring were looked at: no supports.
- The same plate for the X2D, 0.4 mm nozzle, 0.16 mm Standard: success, no warnings, 50 minutes and 17.9 g predicted. **Printed on 16 December 2026 and tried by hand by the owner; neither bolt passed.** Thumb bolt: locks and unlocks, but is easily removed by accident. Hidden bolt: nearly impossible to unlock, and it can come off. Nothing was measured.
- Captive thumb bolt, CAD: the same checks on the same three cutters, all 0; it cannot pass either end of its slot; the button covers the slot open, shut and half way; three places on 82 of 84 outlines (not the star and goat of 40 mm). Its X2D test plate: success, no warnings, 42 minutes and 16.5 g predicted. Toolpaths of one slider and one button were looked at: no supports. **Printed on 16 December 2026 and tried by hand by the owner:** the button can be thinner, the click should hold more strongly, and the small grooves need too much precision. Staying in under force and wear were not reported. Nothing was measured.
- Captive thumb bolt, version 2, CAD: the same checks on the same three cutters and on the test ring, all 0; same stops, slot still hidden, still 82 of 84 outlines. Its X2D test plate: success, no warnings, 48 minutes and 16.3 g predicted, with the sliding faces in layers of 0.08 mm. Toolpaths of the hollows, two sliders and one button were looked at: no supports. Sent to the printer on 16 December 2026; no result yet.
- The program's tests were not run for this change: no program file changed. ESLint and the type check pass on the study's scripts.
