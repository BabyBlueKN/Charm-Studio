## Changelog

### 2026-12-29 - A locked part keeps every hole of its connectors

- A loose peg that leans far, 45 degrees for example: the hole in the part beside a locked one stays. Before, it was filled in without a word, so the peg did not go in.
- A cut that goes through the pointed end of a locked part's peg hole, or leaves less than two printed lines over it, is refused as any other cut through its connector. Before, it was let through.
- Kept splits and files open as they were. New connectors are laid out as before.

## Test results

### 2026-12-29 - A locked part keeps every hole of its connectors

- `keptJoints.test.ts`: a loose peg of 6 mm, 3 mm deep on each side, leaning by 12, 30 and 45 degrees, locked on either side: both parts come out as when it was first made. At 45 degrees this failed before.
- `keptJoints.test.ts`: cuts through the pointed end and up to 0.75 mm over it are told, and cuts from 0.95 mm on are let through, for a peg built in and a loose one, upright and leaning, and for one of 12 mm. All five failed before.
- Not tested in print.
