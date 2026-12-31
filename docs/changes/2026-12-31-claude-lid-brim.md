## Changelog

### Brim beside the smooth support: one wide foot, or brims apart

- A part with the smooth support below it stands in one object with that support, so Bambu Studio's brim runs round both as one. Whether that is wanted is now decided by the app's own standing check, for the part **by its own foot**, and the row in Print says which was taken.
- **The part does not stand by its own foot** (a tall hair that touches the plate on a few mm²): one brim of one layer round part and support together, as a wide foot. It is Bambu Studio's brim, switched on by the app: 6 mm (`holdDefaults.brimMm`), on the outside, no gap, and the first layer is not drawn in, so that the brim lies against support and part. "The slicer decides" is decided by the app in the same way and is never left to Bambu Studio. A brim chosen by hand stays as chosen, round both. Row: "One brim round part and support: the part does not stand by itself."
- **Only where a face that shows lies in the first layer** (1 mm² or more, on a foot that is not small) the app draws that brim itself, round support and part, and keeps 0.8 mm clear of that face. Row: "One brim round part and support, clear of the face that shows: …". A small foot keeps the brim that touches it, also where it shows: small parts came off a real plate where the brim did not touch.
- **The part stands well by itself:** the brims stay apart. The part's brim (chosen, or come by itself for a small foot) is drawn by the app round its foot alone and keeps 0.8 mm from the support; the support gives way 2 mm for the brim of a small foot. Every piece of the support that is higher than 2.5 times its narrow width, stands on a small foot, or is one of several pieces that touch nowhere, gets a brim of its own on the outside, 5 mm, 0.8 mm clear of the part. Row: "The part stands by itself: part and support each have their own brim." / "… its brim keeps clear of the support." / "… only the support has a brim." / "… no brim."
- **Never less wide than with the slicer's brim.** Where the part was to have a brim, part and support with the drawn brims are compared, as one piece, with a sheet of the wished width round both. If they would stand less wide apart, every piece of the support gets its brim; if that is still not enough, the slicer's brim round both stays and the support gives way to nothing. Row: "One brim round part and support: apart they would stand less wide." That is so for a part on one leg with its support beside it: until it reaches the support it stands on that leg alone. Two numbers within 3 % count as the same, as the number is read off squares of half a millimeter.
- Switched off by hand ("None") stays off, and painted brim ears stay as painted.
- **The check after slicing** that a brim of the slicer is in the slice stays on wherever the brim is the slicer's. For a brim drawn by the app there is still no check after slicing.
- **The check of the support after slicing counts layers as they are.** `readBelow` counted the empty layers between support and part by the usual layer height, so one empty layer of 0.2 mm in a print of 0.12 mm read as two. It counts them in the slice's own list of layers now, and the same for how many layers a wall came out too low.
- Numbers, all in `packages/defaults` (`belowDefaults.brim`): `pieceMm` 5, `seenMm2` 1, `sameShare` 0.03, beside `clearMm` 0.8 and `besideMm` 2 of before. None has a source and none is printed.
- **Not in this change:** a check after slicing for a brim drawn by the app. A joined foot for the hairs: the page still says that they need one, as before.

## Test results

### 2026-12-31, the brim beside the smooth support: worked out and sliced, NOT PRINTED

The standing number is the app's own: the height reached against the narrow width of what it stands on, through the middle of the weight, at the worst moment; good below 2.5. Part and support are taken as one piece with their brim, as the brim makes them. Private models; nothing was printed.

| Part | Before: brim | Before: stands | Now: decided | Now: stands |
|---|---|---|---|---|
| Hair part 1 (alone 22.5) | slicer's, 6 mm, small foot | 0.95 | one brim round both, slicer's 6 mm | 0.95 |
| Hair part 2 (alone 31.8) | left to the slicer | 0.96 without a brim | one brim round both, slicer's 6 mm | 0.70 |
| Hair part 3 (alone 40.5) | slicer's, 6 mm, small foot | 0.93 | one brim round both, slicer's 6 mm | 0.93 |
| Sample 1 of support test 3 (alone 0.50) | left to the slicer: none in the slice | 0.50 | apart, no brim | 0.50 |
| Sample 2 (alone 0.95) | slicer's 2 mm round both | 0.62 | apart: own brim and support brim | 0.44 |
| Sample 3 (alone 1.34) | slicer's 2 mm round both | 0.85 | apart: own brim and support brim | 0.60 |
| Sample 4 (alone 0.60) | left to the slicer: none in the slice | 0.59 | apart, no brim | 0.59 |
| Sample 5 (alone 0.66) | left to the slicer: none in the slice | 0.66 | apart, no brim | 0.66 |
| Sample 6, thin lid on walls (alone 0.66) | left to the slicer | 0.66 | apart: support brim (it stands on a small foot) | 0.35 |

- None stands less wide than before. Samples 2 and 3 got the support's brim from the comparison: with the part's brim alone they stood at 0.63 against 0.62.
- **Sliced with Bambu Studio 2.9.2:** the three hairs and samples 1, 2, 3 and 6 as made now, and samples 1, 4 and 5 as made before. Before, "left to the slicer" gave samples 1, 4 and 5 no brim (0 mm of brim line), as now.
- **Brims apart in the slice:** samples 2 and 3: between the lines of the part with its brim and those of the support with its brim the nearest are 1.33 mm apart, middle to middle, 0.83 mm of nothing between them, touching on 0 of 720 mm. Sample 6: 1.08 mm, 0.58 mm between, touching on 0 of 751 mm. The part's own brim lies right beside the whole outline of its foot (58 of 58 mm) on samples 2 and 3.
- **One brim round both in the slice:** the slicer's brim is there on all three hairs (2,137, 1,756 and 5,405 mm of line), and the app's own check after slicing finds it round the part's foot on 100, 100 and 90 % (it warns below 70 %). Along the outline of the support the brim's line touches (middle to middle up to 0.5 mm, lines 0.5 mm wide) on 34, 27 and 81 % and lies within 0.7 mm on 87, 75 and 94 %. On hair part 2 with the first layer drawn in, as Bambu Studio does by itself, it was 0 and 31 %: so the first layer is not drawn in for these parts.
- `lidSupport.test.ts`, "and the brim": a thin post with an arm gets Bambu Studio's brim round both, also with "the slicer decides", a chosen width stays, "None" stays; a tower on a foot that is not small with its underside showing gets the drawn brim clear of it, the same tower with its underside hidden the slicer's brim with the first layer not drawn in, and a small foot that shows keeps the brim that touches it; a leg with a slab to both sides gets a brim round both blocks of its support, 0.8 mm clear of the leg; a low bridge on two small feet keeps its brims apart; a table on one leg keeps the slicer's brim, and its support gives way to nothing. `ownBrim.test.ts`: the brim keeps clear of a face that shows and still joins the rest; pieces of a body that touch nowhere are told apart. `belowRead.test.ts`: one thick empty layer is one, two thin ones are two. `ownSupportWords.test.ts`: the sentences of the row.
