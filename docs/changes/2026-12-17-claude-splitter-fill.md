## Changelog

### 3D Splitter: a flat, solid base

- “Make a base” takes away the feet, makes the bottom flat and fills the space under a dress. It finds the height of the hem by itself and shows it as a red plane; both heights can be changed.
- Seen from above nothing changes: the fill goes straight down from the edge of the dress. Hollows that are closed all around are filled to their top; the air under arms and loose hair is left alone.
- Afterwards it says how much was filled and how much was taken away.
- Works on the whole model or on one part, before or after other cuts. Undo, redo, names and opening it again work as for cuts.
- A model that was changed but not cut into parts can be saved now: “Save the model” gives one STL file. The plate in the view lies under the lowest point.
- Not there yet: the new surface shows in the colour of the part, not in the colour of the dress.

## Test results

### Flat, solid base (2026-12-17, Windows, Chrome)

- New unit tests: the hem is found above the feet; a hollow dress comes out as solid as one made solid (within 0.2 %); a slanted hem; an underside that lies over itself; a closed hollow inside stays; heights outside the model are refused.
- `model-split.spec.ts`: 14 tests pass, two of them new: find the hem, make the base, save (volume within 2 % of the calculated solid), undo, redo, open it again. No WCAG A/AA violations in light at 1440 px and dark at 1024 px.
- Six private figures: all get a base that passes the checks, in 11 to 19 s, and 58 s for one with a ruffled underside.
- About 100 runs on random shapes: no wrong result, three refused (nothing is changed then).
- An independent review before merging found hollows with upright walls left empty without a word, slits along steep walls, touching pieces fused, thin loose pieces dropped, and guesses that would cut a big-headed figure in half. All fixed, each with a test; the result is now looked at from below again and refused when something stayed open.
- Not done: no part was opened in a slicer or printed.
