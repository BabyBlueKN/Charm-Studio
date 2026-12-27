## Changelog

### 2026-12-27 - 3D Splitter - Small parts lie flat, and connectors are chosen by how they print

A figure of 100 mm was printed whose flowers, 9 mm wide, had a square peg underneath. They could not lie flat and stood on support that was hard to take off.

- **A small part gets a flat back without a peg or a pin** (`packages/mesh/src/flatBack.ts`, `cutFlatBack` in `object.ts`). The back is one plane, made under the petals too: what is hollow behind the part is filled up to 1.6 mm, or up to 16 % of its width where that is more. It sits in a shallow seat of its own outline, 0.8 or 0.4 mm deep with slightly leaning walls, so that it lines up. Where the wall behind is too thin for a seat, the back is flat on a flat face and is glued.
- **The wall under petals goes in at 45 degrees** as it goes down (`flatBack.slopes`), so that from the side it lies in their shadow, and needs no support. It is steeper where 45 degrees would leave too small a back. A small bump on its back goes into the seat (`flatBack.seatFrom`), so that the part is no thicker for it: a flower 9 mm wide is 2.7 mm high instead of 3.4.
- **A flat part lies in its own plane**, not square to its seam (`flatBack.ownPlane`), as was done by hand: less is filled under it. Within 1.7 degrees of the plane chosen by hand on one real flower.
- **A flower with a colour of its own** is no longer kept from this because its edge is found like that of an eye.
- **Small goes by the real size**, never by the kind of part (`packages/mesh/src/howHeld.ts`, `splitterDefaults.heldBy`). Up to 15 mm across a part is glued on flat, unless it stands out more than 8 mm or is slender like an arm. From 15 to 30 mm it still is when it weighs under 3 g, is low, and lies on the other part with enough of its face. Anything else gets a connector. The same flower is flat at 9, 10 and 15 cm and gets a connector at 30 and 150 cm, and the choice never goes back as the size goes up.
- **Connectors grow** with parts wider than 100 mm: pegs in width and depth, and the seat of an inlay in depth.
- **The height comes first.** When a file says no height between 2 and 40 cm, or only a guess could be made, one line asks "How tall will it be printed?" before parts are planned or split off with a connector.
- **Another height after the split.** The Size card names the parts that would then be held in another way, and offers to make the parts again. Connectors chosen by hand stay. This works for parts split off and straight cuts; a model with other steps, such as repairs, still has to be undone first.
- **Chosen by print.** The flat back is compared with the cut there was before: the support each needs and what of it lies on the plate, for the size it is printed. The better one is taken. A cut that lies flat enough stays as it was, and an eye keeps its tapered seat.
- **A joint between a small part and another** takes no peg by itself (peg layout 9). One chosen by hand stands on the large part, with the hole in the small one.
- **The list says why:** "Flat back in a shallow seat, prints without support", "Glued on flat, no support under it", "points up, needs no support". When a connector chosen by hand keeps its part from lying flat, a line says that it then needs support.
- **Behind the "?"** of a joint stands why, by size and weight: "12 mm wide, light: flat and glued."
- **New splits only.** New cuts carry cleanup 19 and new peg layouts 9. Splits kept before are made again with their own numbers.
- **Not done:** how colours are divided is unchanged, so the middle of a flower is as deep as it was. A flat back that is only glued has nothing to line it up by.
- The numbers are NOT TESTED in print.

## Test results

### 2026-12-27 - small parts flat - local verification

TODO
