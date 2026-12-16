## Changelog

### Study: a simpler lock between stamp and cutter
- Research only: the program, its defaults and the standard are unchanged. The study is in `docs/research/universal-locking-mechanism/`.
- It proposes two locks to test. The first is a flat bolt hidden in the cutter's rim: it lies behind the rim's edge when open, so an accidental push is less likely, and with a 5 mm rim it hardly sticks out. The second keeps the turning lever, with two new shapes. The lever gets its own winged post in place of the split pin and the C clip. The stamp gets a one-piece springy jaw, glued into a shallow seat, in place of the receiver, its rail and the deep groove. Four parts for a set instead of ten.
- The owner's rule is now a pass or fail gate: an open lock leaves the cutter's opening completely free. An earlier proposal with springs in the cutter's rim broke it and is withdrawn, with its test plate.
- The flat bolt is drawn in two versions: with a wide fingertip tab above a slot, and solid with a narrower grip.
- Three small test plates for the A1: one for each flat bolt, and a piece of cutter edge with three levers. Not printed yet.
- It also shows why the present lock cannot serve two stamps that share one cutter: its place depends on the artwork. The new lever keeps that limit; the flat bolt does not.

## Test results

### 2026-12-16 · Lock study (CAD and slicing only, nothing printed)
- Lever lock, CAD, rigid and nominal: lever, jaw, seat and shaped hole are valid single solids. On whole cutters (circle 75, goat 75, heart 50 mm) with the levers parked, 0 mm³ stands in the opening, and the stamp with its jaws passes in 26 places without overlap. The lever comes out at 225 degrees only, tried every 5 degrees.
- Flat bolt, CAD: 0 mm³ in the opening on circle 75, goat 75 and circle 40 mm with the bolts open, and no overlap while the stamp passes. Open, the bolt lies 0.70 mm behind the rim's edge.
- Placement on 84 outlines: the lever keeps the present lock's places, 73; the flat bolt found three places on all 84.
- Lever test plate sliced with the installed Bambu Studio, A1 0.4 mm, PLA Tough+: success, no warnings, 46 minutes and 10.99 g predicted.
- Flat bolt test plate, same slicer and settings: success, no warnings, 38 minutes and 13.6 g predicted. The toolpaths were looked at layer by layer: no overhang, the gap under the tab stays open.
- Solid flat bolt: same CAD checks on the same three cutters, all 0; three places on 83 of 84 (not the 40 mm star). Its test plate: success, no warnings, 38 minutes and 13.6 g predicted.
- The program's tests were not run for this change: no program file changed. ESLint and the type check pass on the study's scripts.
