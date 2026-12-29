## Changelog

### Print: "Turn the part" looks at every way up, for a split figure too

- On a split, "Turn the part" used to know only the ways that were worked out for its purposes. Now it looks all around the part, and a little closer around the best ways, as it does for a list of files.
- What counts, in this order: no tip and no thin neck; then little that hangs, most of all where it shows, and little height, weighed as "Best way up" does. Skin that shows counts by how rough it gets the further it leans out, as others measured on an A1 (arXiv 2603.09353), and no longer by its marks alone.
- The side is kept with the split, as the one for fewer color changes is, with one step to undo. In "For one part only" both are called "On the side you chose".
- What is thinnest within 2 mm of the plate is judged as the foot of a part, not as a neck.

## Test results

### "Turn the part" on a split, 2026-12-29

- `apps/web/src/export/saferWay.test.ts`: hidden faces may hang; a face counts by how far it leans out.
- `apps/web/e2e/print-ways.spec.ts`: a part of a split that was left on its tip is turned by one press, one step takes it back and forth, and the file is the same again.
- Not tested in print.
