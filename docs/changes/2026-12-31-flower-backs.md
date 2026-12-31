## Changelog

### Clean backs for flowers and hair bands (cleanup 34)

- The flat back of a flower or another small part has even walls and a smooth pad behind it (`CleanRaise` in `packages/mesh/src/flatBack.ts`, `flatEven` in the defaults). Until now the wall under a petal was the torn face that the cut leaves there, and the pad on the hair had lobes and shreds. The wall now goes straight down under the outline of the petals, as when flowers are cut by hand. Nothing stands out between two petals when it is seen from in front.
- The hair behind such a part is one clean solid: loose chips beside the pad go.
- The long narrow joint of a hair band or a belt has no flat face and no peg any more (`PullSizes.strip` in `packages/mesh/src/pull.ts`, `pullStrip` in the defaults). Its hidden face is one smooth sheet between its two edges, and the edges are found on the skins themselves, so they have no teeth. A round joint, and one that never had a flat face, is cut as before.
- Splits kept with cleanup 32 or before are cut as they were.

## Test results

### Clean backs for flowers and hair bands (2026-12-31)

- New tests: one in `flatBack.test.ts` (straight walls, nothing in front of the petals, the pad well inside the edge and large enough to print), three in `pull.test.ts` (a band half round a ball; a band without a flat face and a round cap, both cut the same to the last point), one in `worker.flat.test.ts` (a flower kept with cleanup 32, compared with the code before this change).
- NOT TESTED in print.
