## Changelog

### Print: hair may lie upside down when that needs no support

- A large hollow part, such as hair whose top was cut flat, is laid upside down on that flat top when it needs no support at all that way and stands firmly. If it would need any support, it stays tilted with its hollow side down. Before, a flat side was taken first without asking for support.

## Test results

### Hollow parts on a flat top, 2026-12-28

- `packages/mesh/test/flatWay.test.ts`: a bowl with its top cut flat is turned over; the same with a brim outside, one with a round top, and a tall one with a small flat top keep the hollow side down. The first two fail with the rule from before.
- Not tested in print.
