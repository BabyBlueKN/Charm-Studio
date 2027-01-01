## Changelog

### The check tells what stands tall on something thin, and how much hangs

- **"Look at these" names a piece that grows tall on something thin.** In a real print (0.2 mm nozzle, layers of 0.06 mm) a piece 5 mm tall broke off its thin post, and the check had said nothing: whatever stood on a post counted as held. Each piece of a layer is now followed from where it leaves the rest until it joins it again or ends (`apps/web/src/printing/stems.ts`), with how tall it gets by itself, how large, and on how little. Support right below counts as a hold. What only gets thinner, such as a point, is left alone.
- **"Rough underside" adds up the skin that hangs out over the layer below**, in mm² for each place. Before, a line counted as held as soon as another lay beside it, so a chin and a fringe that came out with loops were not named. Left out: straight bridges, hidden cut faces, the lowest 1.5 mm, and what is told as in the air already. It tells, and does not hold up a file.
- **How tall a loose piece grows by itself is said**, in the layers and before slicing ("It grows 5 mm by itself.", from 2 mm on).
- Limits in `lookDefaults` (`stem…`, `rough…`) and `checkDefaults.growsMm`. They come from ONE real print; the numbers between what failed and what held are careful guesses.
- Measured on the sliced file of that print: the piece that broke off comes out at 7.3 (its height against the side of a square as large as its hold), its twin on a broad foot, which stood, at 1.2; told from 4 on. Two other sliced plates with many parts say nothing about thin holds. The look takes about as long as before (12 s against 13 s for 900 layers, PC busy).
