## Changelog

### A band of neck keeps its color, and a mouth leaves the lip alone (cleanup 38)

- A head cut off flat leaves a band of neck about 1 mm wide on the body. It took the color beside it in pieces, which showed as a gray patch above the rim of a shell and a yellow one under the chin. Along a straight cut such a band now keeps its color all along where some of it stays (`through` of `ownColours`, `packages/mesh/src/smoothSeam.ts`). One that is narrower than a sliver all along goes as before, and so do cuts that follow an edge of color.
- An inlay leans away from skin beside it that runs almost along its way out, as the underside of a lip over a mouth does (`cutInlayLeaned`, `packages/mesh/src/inlayWay.ts`, `inlayLean` in the defaults). A mouth took 8 mm² of the lip along, shown as a red spike at its corner. Eyes and mouths that take none are cut as before.
- A part keeps its name when the rest of its color is asked for after it. A head was called "Belly" where the belly of the plan was what remained of the same object.
- Splits kept with cleanup 37 or before are cut as they were.

- The root of a tail ends along the line where its color ends. One plane through all of its ends ran askew where the root lies against a belly and a shell rim at two heights, and a strip of the root stayed on the body, seen low from the front. The end is now also fitted plane by plane, and taken where it leaves less of the root and takes no more of its neighbors (`rootOf` in `packages/mesh/src/limbEdge.ts`, `rootBetter` and `rootDear` in the defaults). On one figure 7.5 mm² of the root stay where it was 82. Only new plans change: a kept split has its root in the recipe.

## Test results

### The neck, mouth and tail of one figure (2026-12-31)

- New tests in `smoothSeam.test.ts`, `worker.seams.test.ts`, `inlayWay.test.ts`, `model.test.ts` and `tailEdge.test.ts`. Seven files with the mends of cleanup 38: 142 of 142. Typecheck clean.
- NOT TESTED in print.
