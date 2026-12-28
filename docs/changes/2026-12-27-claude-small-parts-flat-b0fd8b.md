## Changelog

### 2026-12-27 - 3D Splitter - Small parts lie flat, and connectors are chosen by how they print

A figure of 100 mm was printed whose flowers, 9 mm wide, had a square peg underneath. They could not lie flat and stood on support that was hard to take off.

- **A small part gets a flat back without a peg or a pin** (`packages/mesh/src/flatBack.ts`, `cutFlatBack` in `object.ts`). The back is one plane, made under the petals too: what is hollow behind the part is filled up to 1.6 mm, or up to 16 % of its width where that is more. It sits in a shallow seat of its own outline, 0.8 or 0.4 mm deep with slightly leaning walls, so that it lines up. Where the wall behind is too thin for a seat, the back is flat on a flat face and is glued.
- **The wall under petals goes in at 45 degrees** as it goes down (`flatBack.slopes`), so that from the side it lies in their shadow, and needs no support. It is steeper where 45 degrees would leave too small a back. A small bump on its back goes into the seat (`flatBack.seatFrom`), so that the part is no thicker for it: a flower 9 mm wide is 2.7 mm high instead of 3.4.
- **A flat part lies in its own plane**, not square to its seam (`flatBack.ownPlane`), as was done by hand: less is filled under it. Within 1.7 degrees of the plane chosen by hand on one real flower.
- **A flower with a colour of its own** is no longer kept from this because its edge is found like that of an eye.
- **Eyes, mouths and other inlays get a deep flat back** (`packages/mesh/src/deepBack.ts`, `splitterDefaults.deepInlay`). One of two printed eyes of 8 x 7 mm, 1 to 1.5 mm thick behind their edge, had failed: its lower edge began in the air. An eye is now about 5 mm thick at 8 mm across, by its own real size, square to its way out, with sides that close by 3 degrees. Lashes go down to the back as wide as they are, and what is open under them is filled, never through the seen face. A cut in which a layer would begin in the air is not taken. Where the head has less room it goes less deep, keeps 0.8 mm behind and round it, and the list says so.
- **Laid on its flat back.** The print layout puts a part with a flat back on that back, also after its middle was cut out (`flatDown`, `ways`). By its estimate alone it had laid four of four real eyes on their side, as that leaves fewer marks on what shows.
- **Slanted back: smoother front, takes longer** (cleanup 20, `leansOf`, `splitterDefaults.leanBack`). A tick box per eye or mouth under More options, off by default. The back leans by 10 to 30 degrees, whichever leaves least of the seen face nearly flat, where layers show as steps. The way out stays the same and the floor of the socket leans along. Nothing may begin in the air or hang out, and 0.8 mm stays behind and round the socket. Without the tick the back is always flat; where that needs support its joint in the list says so and offers "Make it with a slanted back". Not for flowers yet.
- **Room for a deep eye: 0.065 mm a side** (0.12 sat a little loose in a print), only behind the seen edge. A room set by hand is kept. Not proven yet, print pending.
- **Time.** That a part gets no flat back is remembered while it is there, as the same part is cut again after it waited for others, and the search stops when there is no room behind it. One cut of a test figure took 40 s instead of 110 s with the search as it was first.
- **Large figures no longer run out of memory.** Each try of a deep or flat back kept its copies of the whole body until the end; on a figure of 740,000 triangles one eye filled the cutting library (4 GB) and it failed. Each try now lets go of them: 0.8 to 1.1 GB for the same eye.
- **A flake without thickness no longer keeps later parts on the body** (`pinchLeft.ts`). A place pinched by one cut left a speck of 0.000000005 mm2 beside every later cut, and each was refused for its "thickness". Only cuts that were refused before come out otherwise.
- **Specks of colour** under 2 mm2 were dropped from saved projects already; a test now keeps that above the 0.05 mm3 that cost ten filament changes on a print made by hand.
- **Small goes by the real size**, never by the kind of part (`packages/mesh/src/howHeld.ts`, `splitterDefaults.heldBy`). Up to 15 mm across a part is glued on flat, unless it stands out more than 8 mm or is slender like an arm. From 15 to 30 mm it still is when it weighs under 3 g, is low, and lies on the other part with enough of its face. Anything else gets a connector. The same flower is flat at 9, 10 and 15 cm and gets a connector at 30 and 150 cm, and the choice never goes back as the size goes up.
- **Connectors grow** with parts wider than 100 mm: pegs in width and depth, and the seat of an inlay in depth.
- **The height comes first.** When a file says no height between 2 and 40 cm, or only a guess could be made, one line asks "How tall will it be printed?" before parts are planned or split off with a connector.
- **Another height after the split.** The Size card names the parts that would then be held in another way, and offers to make the parts again. Connectors chosen by hand stay. When one of the cuts cannot be made at the new height, or would go through other places, nothing changes: parts, undo steps and connectors stay as they were. This works for parts split off and straight cuts; a model with other steps, such as repairs, still has to be undone first.
- **Chosen by print.** The flat back is compared with the cut there was before: the support each needs and what of it lies on the plate, for the size it is printed. The better one is taken. A cut that lies flat enough stays as it was, and an eye keeps a seat of its own.
- **A joint between a small part and another** takes no peg and no pin by itself (peg layout 9). One chosen by hand is made, on the large part where nothing else is asked for, and the panel says that one this small often prints badly and that flat and glued is better. The same line shows for one that was chosen while the part was larger.
- **The list says why:** "Flat back in a shallow seat, prints without support", "Glued on flat, no support under it", "points up, needs no support". When a connector chosen by hand keeps its part from lying flat, a line says that it then needs support.
- **Behind the "?"** of a joint stands why, by size and weight: "12 mm wide, light: flat and glued."
- **New splits only.** New cuts carry cleanup 20 (19 without the slanted back) and new peg layouts 9. Splits kept before are made again with their own numbers.
- **Not done:** how colours are divided is unchanged, so the middle of a flower is as deep as it was. A flat back that is only glued has nothing to line it up by.
- The numbers are NOT TESTED in print.

## Test results

### 2026-12-27 - small parts flat - local verification

- New tests: `flatBack.test.ts`, `deepBack.test.ts`, `heldWords.test.ts`, `worker.flat.test.ts`, and `held-by-size.spec.ts` in the browser. A flower kept with cleanup 18 comes out as it was, point for point.
- Tried on both eyes of two real figures at 90 and 100 mm: 4.6 to 5.1 mm thick, 27 to 33 mm2 on the plate (15 to 20 before), no layer begins in the air, nothing hangs out past 45 degrees, they come straight off, and the face looks the same from in front.
- Slanted, the same four eyes lean by 30 degrees: what of the face lies within 20 degrees of flat goes from 25 to 12 % and from 51 to 8 %. The face looks the same. Where lashes stand out they become the highest, thinnest part of the print.
- In the browser an eye is split off flat and slanted, in both looks, at 768 and 1440 px, by keyboard and with axe (`held-by-size.spec.ts`).
- Memory and flakes: a test of the room a leaning back takes beside a flat one (fails with the code before), `pinchLeft.test.ts`, and both eyes of a real figure of 740,000 triangles, which could not be cut before.
- Whole suites run on GitHub for this pull request. NOT TESTED in print.
