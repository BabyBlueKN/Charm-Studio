## Changelog

### Print: hair may lie upside down when that needs no support

- A large hollow part, such as hair whose top was cut flat, is laid upside down on that flat top when it needs no support at all that way and stands firmly. If it would need any support, it stays with its hollow side down. A pointed lock beside the flat top, whose tip would begin in the air, and a top that is slightly curved count as reasons too. Before, a flat side was taken first without asking for support. Where the flat rim of the hollow would need support on what shows, the part is tilted when that needs none there.
- A split that was saved before lies as it did.
- A solid part that was cut flat does not count as hollow: with a pin in its cut face it still goes onto any flat side, so that the pin lies and holds.

## Test results

### Hollow parts on a flat top, 2026-12-28

- `packages/mesh/test/flatWay.test.ts`: a bowl with its top cut flat is turned over; the same with a brim outside, one with a round top, and a tall one with a small flat top keep the hollow side down; one that is open above stays on its foot. The first two fail with the rule from before.
- The same tests: a block cut in two lies on its side with its pin or its hole, and a flat face behind a rim still counts as a hollow. `apps/web/e2e/fit-test.spec.ts` (the pin on the Print page) failed before.
- 30 hand-cut parts laid with the old and the new rule, and once more after the two reviews: all lie as before. None of the five hair parts has a flat top that would do without support.
- After two reviews, one test each in the same file: a hollow of 0.8 mm with a brim, a flat rim with support on what shows, a knob of under 1 mm3, a pointed lock (as a piece of its own and as one skin), a top curved by 0.08 mm, one that only stands badly, and the first rule. The first five went the wrong way before. `apps/web/src/split/holding.test.ts`: the number of the rule is kept in a saved split.
- `apps/web/src/split/keptResults.test.ts`: what holds a part is not taken from a split that was laid by the older rule.
- Not tested in print.
