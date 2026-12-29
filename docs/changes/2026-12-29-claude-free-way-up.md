## Changelog

### Print: "Turn the part" looks at every way up, for a split figure too

- On a split, "Turn the part" used to know only the ways that were worked out for its purposes. Now it looks all around the part, and a little closer around the best ways, as it does for a list of files.
- What counts, in this order: no tip and no thin neck; then little that hangs, most of all where it shows, and little height, weighed as "Best way up" does.
- The way is kept with the split as a direction, with one step to undo. In "For one part only" it is called "Turned so that it stands"; any other choice there takes its place. Older splits open as before.
- What is thinnest within 2 mm of the plate is judged as the foot of a part, not as a neck.

## Test results

### Any way up kept with a split, 2026-12-29

- `apps/web/src/split/goals.test.ts`: a part with a side down that was chosen for it, in the files, its cost, one step back and forth, and the same files after opening again; damaged directions are refused. `apps/web/src/export/saferWay.test.ts`: hidden faces may hang.
- `apps/web/e2e/print-ways.spec.ts`: a part of a split that was left on its tip is turned by one press, one step takes it back and forth, and the file is the same again.
- Not tested in print.
