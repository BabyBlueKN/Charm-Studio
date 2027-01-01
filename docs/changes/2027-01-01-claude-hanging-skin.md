## Changelog

### Fixed
- Print: the check before saving now names a part whose underside hangs over nothing, such as a hem, a sleeve or a chin. Nothing of it starts in the air, so all eight questions called it good, and a real print came out with loops there. What our support does not reach is named too, and a single thin post does not count as holding it. What nobody sees, short bridges in any direction and small curls are left out.
- Position for me: a part that needs our support is no longer turned onto a small foot where much more of it hangs over nothing.

## Test results

### Skin that hangs over nothing
- 2027-01-01, claude/hanging-skin: `hangs.test.ts`, `checkRules.test.ts`, `position.test.ts` and a browser test in `one-check.spec.ts`. Without the change the hem is called good, and the part is turned.
- Measured on the seven parts of a real print at 0.2 mm layers: 75, 77 and 66 mm2 hang on the three that came out badly, none on the four others. With the support the app makes today 23, 3 and 47 mm2 are left, which hang over the part itself; that is now said before saving.
- Nothing was printed with this change.
