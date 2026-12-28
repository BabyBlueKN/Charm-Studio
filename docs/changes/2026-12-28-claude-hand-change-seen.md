## Changelog

### Filaments.csv: a change made by hand is never missed (2026-12-28)
- Whoever saved Filaments.csv by hand in the moment the computer had just written or read it could lose that change: it was not seen, and the next change in the app wrote over it. Now it counts like any other change made by hand.

## Test results

### Filaments.csv: a change made by hand is never missed (2026-12-28)
- Found through `shared-lists.spec.ts` ("the file changed by hand is in the app within seconds"), which failed now and then on GitHub: the folder noted the mark of the file from the disk only after it had also written the times, so a change made between the two counted as its own.
- A new unit test changes the file in exactly that moment, after a write and after a read. It failed before (2 rolls in place of 5) and passes now.
