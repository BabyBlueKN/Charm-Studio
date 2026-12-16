## Changelog

### Study: a simpler lock between stamp and cutter
- Research only: the program, its defaults and the standard are unchanged. The study is in `docs/research/universal-locking-mechanism/`.
- It proposes three small springs that print as part of the cutter, in place of the ten loose parts of the present lock, and one small notch in the stamp's edge in place of the grooves in its back.
- It holds an audit of the present lock, sixteen ideas compared, three worked out in CAD, a test plan, and a specification for building it later.
- First test piece: three small rings and a disc for the A1. Not printed yet.
- It also shows why the present lock cannot serve two stamps that share one cutter: its place depends on the artwork. The proposed one can.

## Test results

### 2026-12-16 · Lock study (CAD and slicing only, nothing printed)
- CAD, rigid and nominal: the three designs are valid single solids on a straight edge and on curves of 20 and 40 mm outward and 30 mm inward. The stamp was moved from 12 mm outside to 14 mm past: 261 places for the click and the insert, 131 for the slide. Largest overlap 0.005 mm³, and 0.062 mm³ while an insert slides into place on an inward curve.
- The click on three whole cutters (circle 75, goat 75, circle 40 mm): valid, one body, no overlap in 77 places each.
- Placement on 84 outlines: the click found three places on 84, the present lock its two places on 73.
- First test piece sliced with the installed Bambu Studio, A1 0.4 mm, PLA Tough+: success, no warnings, 52 minutes and 19.52 g predicted. The toolpaths show the springs free from the first layer.
- The program's tests were not run for this change: no program file changed. ESLint and the type check pass on the study's scripts.
