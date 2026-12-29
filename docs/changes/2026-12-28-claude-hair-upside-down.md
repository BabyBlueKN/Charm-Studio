## Changelog

### Print: hair may lie upside down when that needs no support

- A large hollow part, such as hair whose top was cut flat, is laid upside down on that flat top when it needs no support at all that way and stands firmly. If it would need any support, it stays tilted with its hollow side down. Before, a flat side was taken first without asking for support.
- A solid part that was cut flat does not count as hollow: with a pin in its cut face it still goes onto any flat side, so that the pin lies and holds.

## Test results

### Hollow parts on a flat top, 2026-12-28

- `packages/mesh/test/flatWay.test.ts`: a bowl with its top cut flat is turned over; the same with a brim outside, one with a round top, and a tall one with a small flat top keep the hollow side down; one that is open above stays on its foot. The first two fail with the rule from before.
- The same tests: a block cut in two lies on its side with its pin or its hole, and a flat face behind a rim still counts as a hollow. `apps/web/e2e/fit-test.spec.ts` (the pin on the Print page) failed before.
- 30 hand-cut parts laid with the old and the new rule: all lie as before. None of the five hair parts has a flat top that would do without support.
- Not tested in print.
