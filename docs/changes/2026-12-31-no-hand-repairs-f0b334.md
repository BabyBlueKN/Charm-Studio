## Changelog

### Fewer places to mend by hand after an automatic split (cleanup 32)

- Small pieces that a cut leaves loose and that show on the figure are no longer thrown away. Each is joined to the part it lies on, so no dent with a bare face stays behind (`packages/mesh/src/crumbsBack.ts`, `crumbsBack` in the defaults). Only for the cut that is kept, and only where the part still comes off with it.
- When cuts are weighed against each other, skin of a triangle that the line divided is told right from wrong by where it lies (`byPlace` of `wrongSkin`). Added up, two mistakes in one triangle canceled out.
- The plan takes a neck and an arm apart where only a thread of hidden skin joins them (`byThread`, `shapeParts.skin.thread`), so the arm is a part with its own name.
- Splits kept with cleanup 31 or before are cut as they were.

## Test results

### Fewer places to mend by hand (2026-12-31)

- New tests: `packages/mesh/test/crumbsBack.test.ts` (3), two in `lostSkin.test.ts`, one in `shapePlan.test.ts`. All pass.
- NOT TESTED in print.
