## Changelog

### 2026-12-30 - Hand paint of a kept split at another size (3D Splitter)

- A kept split that is made again at another size now has the filament of every part that was painted whole. Before, it was gone without a word.
- Strokes painted by hand cannot always be placed again at another size. Then the app says on which parts, so that you can paint them again.

## Test results

### 2026-12-30 - Hand paint of a kept split

`newSize.test.ts`: one part painted whole, one with strokes, kept, cut otherwise, made 1.5 times as large, and the kept split taken. Red before the repair. A probe at 0.67, 1.5 and 2.4 times the size had shown no paint on any of three parts with smoothed seams; with straight cuts on five sizes each triangle kept its place.
