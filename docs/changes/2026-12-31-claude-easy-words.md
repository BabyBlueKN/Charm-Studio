## Changelog
### 2026-12-31 Measure says that it is getting ready, and the assistant says "Slides in"
- Measure, Arm or leg: what the ring needs is made before the first ring, and "Getting ready…" stays until then. On a model of a million triangles the first ring came after a second or more without a word. A place that the pointer went to meanwhile gets its ring by itself.
- The assistant calls the connector "Slides in", as the page does, and no longer a taper. The word it gives to the app stays `taper`, so nothing that was kept changes.

## Test results

### 2026-12-31 Measure says that it is getting ready, and the assistant says "Slides in"

- For a ball of a million triangles the table of the ring takes 1.2 seconds on this computer, and a ring after that 0.05 seconds.
- `measure-tile.spec.ts`: 6 of 6 green, now also with one single move of the pointer while the part is read anew. The unit tests of Measure and of the assistant: 101 of 101 green. Types clean.
