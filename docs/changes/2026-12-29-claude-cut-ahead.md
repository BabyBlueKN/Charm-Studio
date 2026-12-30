## Changelog

### The edges of a cut part (2026-12-29)

- Closing the points and edges of a cut part again takes about half as long. The table of its edges keeps two whole numbers instead of one very large one, with the same result.

## Test results

### The edges of a cut part (2026-12-29)

- `packages/mesh/test/cutFaster.test.ts`: the new table of edges keeps what a `Map` keeps, also when it grows and when numbers are taken away. Old and new were also compared on made-up figures of up to 170,000 triangles, whole and damaged: the same corners, triangles and order in all 48 cases.
