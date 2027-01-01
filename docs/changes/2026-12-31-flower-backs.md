## Changelog

### Clean backs for flowers and hair bands (cleanup 36)

- The flat back of a flower or another small part has even walls and a smooth pad behind it (`CleanRaise` in `packages/mesh/src/flatBack.ts`, `flatEven` in the defaults). Until now the wall under a petal was the torn face that the cut leaves there, and the pad on the hair had lobes and shreds. The wall now goes straight down under the outline of the petals, as when flowers are cut by hand. Nothing stands out between two petals when it is seen from in front.
- The hair behind such a part is one clean solid: loose chips beside the pad go.
- A planned part with a flat back that leaves more than 5 mm2 of skin on the wrong side of its cut, and whose joint is long and narrow as that of a hair band, is cut a second time without a flat face and without a peg (`PullSizes.strip` in `packages/mesh/src/pull.ts`, `stripInstead` in the model worker, `pullStrip` in the defaults). Its hidden face is then one smooth sheet between its two edges, and the edges are found on the skins themselves. That cut is kept only where it leaves at most half as much skin on the wrong side and still comes off; every other part is cut as before. On a real band: 20.9 mm2 before, 8.2 now.
- A planned part with a flat back that leaves more than 5 mm2 of what shows on the wrong side is also cut along its other ways (`cleanerWay` in the model worker, `pullCleaner` in the defaults). The first one that leaves at most half of that there, and comes off, is kept. Until now the way with the flat back was taken by a guess made before anything was cut: a bodice got a torn seam at the chest, though the next way was clean.
- Splits kept with cleanup 35 or before are cut as they were.

## Test results

### Clean backs for flowers and hair bands (2026-12-31)

- New tests: one in `flatBack.test.ts` (straight walls, nothing in front of the petals, the pad well inside the edge and large enough to print), two in `pull.test.ts` (a band half round a ball; a steep band and a round cap have no such cut), two in `worker.strip.test.ts` (the band gets the second cut, 24.1 to 9.7 mm2 on the wrong side, and with cleanup 35 the one it had; the cap is the same), one in `worker.flat.test.ts` (a flower kept with cleanup 35, compared with the code before this change).
- New file `worker.cleaner.test.ts`, two tests: the next way is taken where the first is spoiled, not for a split kept with cleanup 35; the first stays where no other is clearly cleaner.
- On the real bodice, each of its three ways cut by itself: 23.0, 7.4 and 28.1 mm2 of what shows on the wrong side. The first was taken, now the second is.
- NOT TESTED in print.
