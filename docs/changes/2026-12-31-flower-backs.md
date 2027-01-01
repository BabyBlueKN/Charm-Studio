## Changelog

### Clean backs for flowers and hair bands (cleanup 36)

- The flat back of a flower or another small part has even walls and a smooth pad behind it (`CleanRaise` in `packages/mesh/src/flatBack.ts`, `flatEven` in the defaults). Until now the wall under a petal was the torn face that the cut leaves there, and the pad on the hair had lobes and shreds. The wall now goes straight down under the outline of the petals, as when flowers are cut by hand. Nothing stands out between two petals when it is seen from in front.
- The hair behind such a part is one clean solid: loose chips beside the pad go.
- A planned part with a flat back that leaves more than 5 mm2 of skin on the wrong side of its cut, and whose joint is long and narrow as that of a hair band, is cut a second time without a flat face and without a peg (`PullSizes.strip` in `packages/mesh/src/pull.ts`, `stripInstead` in the model worker, `pullStrip` in the defaults). Its hidden face is then one smooth sheet between its two edges, and the edges are found on the skins themselves. That cut is kept only where it leaves at most half as much skin on the wrong side and still comes off; every other part is cut as before. On a real band: 20.9 mm2 before, 8.2 now.
- A planned part with a flat back that leaves more than 5 mm2 of what shows on the wrong side or bare is also cut along its other ways, and along the best of them, if that is better, leaned a little to each side (`cleanerWay` in the model worker, `pullCleaner` in the defaults, `along` of `PullSizes`). The best that comes off is kept where it leaves at most half of that. Until now the way with the flat back was taken by a guess made before anything was cut: a bodice got a torn seam at the chest.
- A speck of skin that lies in the hidden face of an earlier cut is no skin for the next straight cut (`specksMm2` of `PullSizes` and in the defaults). One of 0.024 mm2 inside a figure pulled the cut of a bodice up to itself and left a thin horn of 3 mm on the skirt below it.
- “Split it for me”: where the straight cut of a part is not good enough, it is cut along its own edge. While other parts can still come off first, that cut is no longer kept when it would lock the part in; the part waits for the others. On a real figure the face was cut so while the hair was on, and could not be taken out. A part that nothing can free is cut as before.
- Splits kept with cleanup 35 or before are cut as they were.

## Test results

### Clean backs for flowers and hair bands (2026-12-31)

- New tests: one in `flatBack.test.ts` (straight walls, nothing in front of the petals, the pad well inside the edge and large enough to print), two in `pull.test.ts` (a band half round a ball; a steep band and a round cap have no such cut), two in `worker.strip.test.ts` (the band gets the second cut, 24.1 to 9.7 mm2 on the wrong side, and with cleanup 35 the one it had; the cap is the same), one in `worker.flat.test.ts` (a flower kept with cleanup 35, compared with the code before this change).
- New file `worker.cleaner.test.ts`, three tests: another way is taken where the first is spoiled, not for a split kept with cleanup 35; the best way is leaned where none is clean; the first stays where no other is clearly cleaner.
- On the real bodice, cut by itself along each way, mm2 of what shows on the wrong side and bare: 28.0, 9.9 and 34.0 along its three ways, 5.9 along the second one leaned. The first was taken, now the last is.
- One new test in `pull.test.ts`: a speck in the face of an earlier cut changes nothing.
- NOT TESTED in print.
