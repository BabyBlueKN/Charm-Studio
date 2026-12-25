## Changelog

### 2026-12-25 - Natural parts: nothing left loose, and like things treated alike (CX-68)

- **What would fall off comes off as a part.** The band between hair and a bun was left out of the plan, so it lay loose once both were off. An area that nothing holds after the ticked parts are off is now ticked too (`leftLoose`).
- **Flowers of one colour and size come off all of them, or none** (`twinTimes`, `twinGroove`), and so do two shoes or two earrings. Before, two of four flowers in a braid stayed on it, as their groove is shallow on one side.
- **A hem is one part**, also when one end was read as a pattern and the other as plain, or when a narrow fold of the skirt parts it (`foldMm`).
- **A stain or a shadow in a fold is no part** (`stainApart`, `stainDeg`, `stainOther`): a small area on one thing in nearly its colour, or in its colour but darker.
- **The white of an eye stays with the eye** (`whiteApart` and what follows it). Among few colours it counted as skin, so one of two eyes was not found on one figure. Only what is white or grey is taken, and only on something of one even colour.
- **No hidden lump is left over when the last thing is taken off a piece** (`leftShare`): the hair of a head whose face, eyes and band came off before left a lump of the inside that nobody asked for. Something with skin on it stays a part.

### 2026-12-25 - Parts come straight off, with square pegs; eyes take their lashes along (CX-68, cleanup 16)

- **A natural part is cut so that it comes straight off** (`packages/mesh/src/pull.ts`, `cutPull`): the way out is looked for among many, the face of the cut has no overhang along it, and square pegs along the same way stand on the rest. The owner had found it "concerning that only 25 parts out of 76 has a connector". Where a part has no such way it is cut along its own edge as before.
- **What would catch on the way out goes with the part**, and a small piece that would hang on nothing goes along too. What would cut the part in two is left where it is. All that lies behind something in the way is taken out in one sweep, so that nothing catches between two tried distances either.
- **The order is found while cutting**: a part on which others still hang waits; one that links two large ones, a face between the hair and the body, waits until each of the others was tried. Only then is it cut as before.
- **An eye comes off with all of its lashes and its rim** (`wholeMark.ts`, `InlaySizes.whole`): "i can still see some eye lashes remaining on the face" (owner). Its edge was evened as that of a limb, which cut the tips off. Now what has its colour goes with it, it is cut along all that is seen of it from in front, and the plug behind it has the shape of the eye without the lashes. The light of the skin on a lash is shown in the colour of the lash, and specks left on the face in that of the skin.
- Known limit: an eye's edge, or that of another small part of one colour, can take a little of a neighbour of the same colour that almost touches it.
- Splits saved before keep the cleanup they were made with and come out as they were.
- The browser tests share eight machines instead of seven: the splitter's own have grown.

## Test results

### 2026-12-25 - Natural parts: nothing left loose, and like things treated alike (CX-68)

- `manyColours.test.ts`: 14 passed, five of them new, on made-up sheets: a hem half pattern and half plain; a hem parted by a fold of 3 mm (one part) and by 12 mm (two); a stain, a shadow, a button and a flower in the same dent; a band left loose between two parts; an eye with its white, beside a blush.
- Private figures (not in the repository): one that was cut into 26 parts, 12 of them loose bits, comes out as 14. On all seven private figures both eyes are found.
- All unit tests in three shards: 3,735 passed, 13 skipped, 1 failed (`cutCrumbs.test.ts`, after its size limit had been raised). The limit was put back and the lump dealt with by `leftShare`; after that the tests of `apps/web/src/split`, `cutCrumbs` and the defaults: 379 passed, 3 skipped. The full set was not run again on this computer after that change.
- Typecheck and build pass; eslint passes on the files of the last change.
- Browser tests `many-colours`, `clean-split` and `ready`: 15 passed, 1 failed. The one that failed (a pointed-at row lights its part up) passed 12 times when repeated, six of them under heavy load, and passes on GitHub; the cause of the one failure is not known.
- Full cuts of all seven private figures with this version: 11, 11, 10, 9, 14, 15 and 13 pieces, as planned; every cut worked at the first try and no loose piece is left at the end. 9 to 25 minutes a figure, three at a time.
- 25 of the 76 parts cut off got a connector with the cut. The others did not: no room behind it (20), it could not be made safely (16), held from all around (14), too small (1). The pegs that can be added after the cut were not tried on these figures, nor whether all parts go together.
- NOT printed.