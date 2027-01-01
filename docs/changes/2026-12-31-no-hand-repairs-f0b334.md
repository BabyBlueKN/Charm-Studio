## Changelog

### Fewer places to mend by hand after an automatic split (cleanup 35)

- A part of a plan whose cut would leave a bare or torn place on the figure is no longer handed out. The other ways of cutting are tried, then it waits for the other parts, and if nothing helps it stays on and the page says so in plain words (`BARE`, `plannedCut` in the defaults). By hand, or with a connector chosen by hand, it is cut as before. How much may be missing goes by the size of the whole figure, and by the size of the part itself only once it can wait no longer; until then only half as much may be on the wrong part.
- Small pieces that a cut leaves loose and that show on the figure are no longer thrown away. Each is joined to the part it lies on, so no dent with a bare face stays behind (`packages/mesh/src/crumbsBack.ts`, `crumbsBack` in the defaults). Only for the cut that is kept, and only where the part still comes off with it. This holds for the cuts of a plan too.
- In a plan, no piece that shows more than 4 mm² is left out because it would catch (`plannedCut.dropsSeenMm2`).
- A flower or another small part on hair gets its flat back at half height, on a pad of the hair that nobody sees (`flatRaise`, `packages/mesh/src/flatBack.ts`). The filling behind the petals is gone. Such a part is glued on flat: it has no seat that lines it up. Where it cannot be raised, the shallow seat is tried as before.
- Hair in front of a band and hair behind it are two parts, Fringe and Hair (`bandBetween`).
- Where the color of a band runs into that of the hair is no part of its own any more. It goes with the band (`stainOf`, `shapeParts.stain`).
- A lump of the inside that came loose in a cut is no part of its own any more: it goes back to the part it lies on (`lumpsBack`, `crumbsBack.skinShare`). So does a chip of up to 15 mm³ that nobody asked for (`crumbsBack.leftMm3`). Where rounding leaves hair-thin films between the two, points less than 0.01 mm apart become one, so that they are one closed solid (`crumbsBack.closeMm`). It is so too where a planned part comes off only on the last try, cut as it is with no filling and no connector.
- Only what lies flat in the skin or goes into it is taken for an eye or a mouth and gets lashes and a rim (`liesIn`, `markLies`). An arm, a leg and a flower no longer take skin of their neighbors along, and a collar is no longer cut as if it were an open mouth: that gave a slab through the chest.
- Gloves whose hands touch are one part, as bare hands already were.
- The plan takes a neck and an arm apart where only a thread of hidden skin joins them (`byThread`, `shapeParts.skin.thread`), so the arm is a part with its own name.
- A planned part whose area lies in several places comes off in as many pieces. Each of them is now named after the part ("Skirt, piece 2"); "Loose piece" stays for what nobody planned. They count as one part, so that they keep no other part from being cut.
- When cuts are weighed against each other, skin of a triangle that the line divided is told right from wrong by where it lies (`byPlace` of `wrongSkin`). Added up, two mistakes in one triangle canceled out.
- What was refused once is not cut again while nothing else came off, and the try without a connector takes the way the part comes off from the try before it (`refused` in `model.ts`, `pulledLast` in `worker.ts`). On a large part each of these took minutes.
- Splits kept with cleanup 34 or before are cut as they were.

## Test results

### Fewer places to mend by hand (2026-12-31)

- New tests: `packages/mesh/test/liesIn.test.ts` (3), `packages/mesh/test/crumbsBack.test.ts` (6), two in `lostSkin.test.ts`, four in `shapePlan.test.ts`, one each in `flatBack.test.ts`, `manyNames.test.ts`, `model.test.ts` and three in `worker.seams.test.ts`, one in `planCount.test.ts`, one in `worker.mouth.test.ts`, and for what was refused once, one in `model.test.ts` and one in `worker.alarms.test.ts`. `worker.flat.test.ts` tests the raised back, and the seat for splits kept before.
- NOT TESTED in print.
