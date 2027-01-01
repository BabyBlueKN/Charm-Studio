## Changelog

### Fixed

- Plates printed one color after another: laying out could stop with an error when a part moved to another plate and the parts of its color had been laid out before in another order. This was rare: one or two of 1,500 made-up plates with 20 parts in four colors. Now every part finds its place.

## Test results

### Laying out by color, 2027-01-01

- New test: 1,500 made-up plates with 20 parts in four colors, and every part is placed once (`packages/bambu3mf/test/byColour.test.ts`). It failed before the mend.
