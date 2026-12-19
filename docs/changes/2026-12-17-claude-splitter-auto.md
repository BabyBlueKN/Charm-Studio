## Changelog

### 3D Splitter: split it for me

- “Split it for me” cuts a model by itself until every part fits your printer and needs little support. You choose the printer and how many parts there may be at most, and can stop it between two cuts.
- Seams keep away from the front and from painted details. Afterwards the parts are turned the best way for printing, and you can see them on the plate.
- Every cut is an ordinary cut: undo takes it back, and hidden parts are left alone.

## Test results

### The automatic split (2026-12-17, Windows, Chrome)

- `autoSplit.test.ts`: a block is left alone; a bar that is too long is cut into the fewest pieces that fit; a ball loses more than 80 % of its support with a cut from side to side; no cut where a seam costs more than it saves, or through painted details.
- `model-split.spec.ts`: two new tests (light 1440 px, dark 1024 px): a bar split, shown on the plate, nothing left to do, undone, a small printer with too few parts allowed and then enough. All 28 tests of the file pass.
- Six private figures of 0.5 to 1.1 million triangles: one or two cuts each, estimated support 21 to 50 cm³ before and 1 to 6 cm³ after. In the app two of them took 33 and 72 s; stopping takes effect after the current step, up to 20 s.
- Not done: the estimates were not compared with a slicer, and nothing was printed. Only straight cuts are made; arms, hair or an apple are still split off by clicking them.
