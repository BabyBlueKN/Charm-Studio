## Changelog

### Study: a simpler lock between stamp and cutter
- Research only: the program, its defaults and the standard are unchanged. The study is in `docs/research/universal-locking-mechanism/`.
- It proposes to keep the turning lever, with two new shapes. The lever gets its own winged post in place of the split pin and the C clip. The stamp gets a one-piece springy jaw, glued into a shallow seat, in place of the receiver, its rail and the deep groove. Four parts for a set instead of ten.
- The owner's rule is now a pass or fail gate: an open lock leaves the cutter's opening completely free. An earlier proposal with springs in the cutter's rim broke it and is withdrawn, with its test plate.
- A push-in bolt is worked out as second choice.
- First test piece: a piece of cutter edge and stamp edge with three locks, for the A1. Not printed yet.
- It also shows why the present lock cannot serve two stamps that share one cutter: its place depends on the artwork. The new lever keeps that limit.

## Test results

### 2026-12-16 · Lock study (CAD and slicing only, nothing printed)
- Lever lock, CAD, rigid and nominal: lever, jaw, seat and shaped hole are valid single solids. On whole cutters (circle 75, goat 75, heart 50 mm) with the levers parked, 0 mm³ stands in the opening, and the stamp with its jaws passes in 26 places without overlap. The lever comes out at 225 degrees only, tried every 5 degrees.
- Bolt, CAD: 0 mm³ in the opening on circle 75, goat 75 and circle 40 mm with the bolts open.
- Placement on 84 outlines: the lever keeps the present lock's places, 73; the bolt found three places on 82.
- First test piece sliced with the installed Bambu Studio, A1 0.4 mm, PLA Tough+: success, no warnings, 46 minutes and 10.99 g predicted.
- The program's tests were not run for this change: no program file changed. ESLint and the type check pass on the study's scripts.
