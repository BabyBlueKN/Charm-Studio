## Changelog

### Smooth support: the closed lid is the app's own support now

- The second support test is printed and rated (below). The closed, ironed lid with one empty layer came off best and left the cleanest underside, so `belowDefaults.kind` is `lid`.
- **Print makes it by itself.** Where a part has enough that hangs, hidden or not, and Bambu Studio makes no support, a smooth block stands below it from the plate up. One empty layer stays between it and the part, so it touches the part nowhere: the part is lifted off.
- It is not made by itself where "From Bambu Studio" is chosen as support, for a figure that was tilted onto a foot of ours (the foot stays), where a small part can lie flat (that is said, as before), or for a very small part. A check box in "Smooth support" switches it off or on for each part.
- **One empty layer, counted in layers as they are printed.** For every cell of the lid: the lowest layer in which the part prints anything within the free room (0.25 mm) and half a line sideways; the lid ends where a layer ends, one whole layer below that. So exactly one layer stays empty below a flat skin at 0.08 to 0.2 mm layers, and two or three below a skin that rises.
- **The lid no longer joins the part in specks.** Before, its height was taken from the underside at the middle of each cell (0.25 mm) only. A strand or a tip between two middles was missed, and the lid stood up into it. Now the lowest of the part over the whole cell counts. Sliced: 0.00 mm² joined on three hair parts at 0.08, 0.12 and 0.2 mm layers (before 0.6 to 8.5 mm²).
- **A thin lid on thin walls where the block takes long.** The same lid 1.2 mm thick on walls half a millimeter wide: long walls every 4 mm with short ones across, set like the joints of bricks. Print takes it by itself only where the block would add more than 45 minutes or stands higher than 15 mm, and where the thin one is at least 10 minutes quicker by the estimate, since it came off less easily in the test print (3.5 / 3.8 against 4.3 / 4.5). The row says which one it is and both times, and one press ("Use thin walls" / "Use a closed block") changes it.
- **Nothing that adds hours comes by itself.** Where the support would add more than two hours (every whole figure tried), Print does not make it: the row says "Smooth support would add about … g, … min, so it is not made by itself. Tick to use it." and how many mm² hang over the part itself and would still have nothing below.
- **Only the lid is ironed.** In the file the lid is a part of its own inside the object, with one line round it, a tenth filled, three closed layers on top and its top ironed: as the rated samples were printed. The part itself has none of these settings.
- **Never the slicer's support as what is left.** A part with a lid has Bambu Studio's support switched off. What hangs over the part itself has nothing below it; the row says how many mm² and to lay the part another way or cut it. Only where someone painted green that the lid does not reach, that painting stays.
- A lid stands by itself: a tall narrow post gets a flat foot or a tie, as worked out for the kinds before. The row says so when one still stands badly.
- Also for a model that is not cut, which has no hidden faces.
- **On the page:** the group is called "Smooth support". Each part has one line, "Smooth support, made to lift off: about … g, … min.". The first choice of "Support" reads "Ours, smooth". The thin ribs of before are under "More options" in the same group; they are no longer chosen by themselves anywhere.
- The hollow support with small touches of before is not in the group "Smooth support" any more. It is value 5 of "Our support" now, and it is still what the button "Our support" gives a part that would fall over, as it is the only support of ours that holds a part.
- **A design saved before this change:** value 1 of "Our support" for a part meant the hollow support with small touches. It is the smooth support now. Such a part gets the smooth block below what hangs when the design is opened again, and no longer a support that holds it; if it would tip over, the page says so and offers a brim or a foot.
- **The smooth support holds nothing, and the checks know it.** It touches the part nowhere. Whether a part can stand while it prints, and whether it needs a brim or a joined foot, is worked out without it: a plate on a thin leg is named with the support as without it. (Before, the support counted as if it held the part, and the warning went away.)
- **It keeps clear of a foot.** With a joined foot, or under a figure that was tilted onto a foot of ours, the smooth support keeps the same room from the foot as from the part and stands nowhere on it. The tilted figure keeps its foot when the smooth support is chosen for it too.
- **Switched off, it can be switched on again.** A part keeps its row in "Smooth support" wherever a block could stand below it: also a model that is not cut, a part of which only faces that show hang, a figure tilted onto a foot, and where Bambu Studio makes the support.
- **Several files:** that page has no row yet that would say the smooth support with its grams and minutes and switch it off, so none comes there by itself (`lidAsked`, set in `howOf`). The row is written with that page's settings for one part, in a change of its own; this line goes out with it.
- **What the learning is told:** a part with the smooth support is "lid", neither "no support" nor support of ours that holds, both for the hints before a print and in the facts of a saved file. How well it comes off is then remembered for it alone.
- Under "Ours, hard to take off" the page said that what it does not reach has no support. It says now that the other parts get smooth support where something hangs.
- The two numbers of the row are in `packages/defaults`: a tall narrow support is said from `holdDefaults.lever.brimFrom`, and what is left without support from `belowDefaults.saidFromMm2` (the same bar as `cradleDefaults.leftMm2`).
- **What it costs is said before slicing:** the row gives grams and minutes, worked out from the lid's outline, its foot and the layer height, fitted to sliced lids (below).
- **Layers that change in height (found by the second reader, 2026-12-31).** The room below the part was one usual layer, but layers that follow the shape get up to 0.2 mm thick in a print of 0.12 mm, and 0.28 mm with "Faster": the top of the support and the bottom of the part then lay in two layers that follow each other, with no empty one between. The support is now made to the layers its object really gets: when the file is put together and the list of layers is known, it is made once more, so that exactly one layer of that list stays empty. For that the list follows the slopes of the part alone, no longer those of the support below it, or it would change with the support. Until the list is known, and by color (where an object takes the finest layers of its parts, which is settled later still), the room is the thickest layer any of its parts may get. With even layers nothing changes, unless an object has a layer height of its own: then the support is made to that (built, not tested).
- **The hollow support is offered again beside the smooth one** for a part that hangs and would also tip over, whether the smooth one was chosen or came by itself. The smooth support holds nothing, and its row had taken that button away.
- **Not in this change:** the walls with nothing joined are not made by Print. A part whose layers change in height gets the room of the thickest layer it may get below the skin, not counted in layers, and the row says that the room is not one layer everywhere. A lid stands on the plate only, not on the part.

## Test results

### 2026-12-31, the second support test, printed and rated

- **What was printed:** 24 samples on one plate, one print, A1, 0.12 mm layers, PLA (matte or basic was not noted). One rating by the owner, 1 to 5, 5 best: how easily it came off / how clean the underside was.

| Kind | Flat | Round one way | Ball | Strands of hair | Mean |
|---|---|---|---|---|---|
| Closed lid, ironed, one empty layer | 5 / 5 | 4 / 4 | 5 / 5 | 3 / 4 | **4.3 / 4.5** |
| The same with two empty layers | 2 / 2, not printed well | 5 / 3 | | | 3.5 / 2.5 |
| The lid not ironed | 1 / 5 | | | | 1 / 5 |
| The lid with a grip | 2 / 5 | | | | 2 / 5 |
| The lid in three strips | 2 / 4 | | | | 2 / 4 |
| Thin lid on thin walls | 3 / 4 | 4 / 4 | 5 / 3 | 2 / 4 | 3.5 / 3.8 |
| Ribs 2.7 mm apart | 1 / 1, not printed well | 3 / 3 | | | 2 / 2 |
| Wavy wall with four teeth | | 2 / 1 | 3 / 2 | 3 / 2 | 2.7 / 1.7 |
| Wavy wall, nothing joined | | 4 / 2 | 5 / 2 | 5 / 3 | 4.7 / 2.3 |
| Bambu Studio, tree | | 2 / 4 | | | 2 / 4 |
| Bambu Studio, normal | | 4 / 4 | | | 4 / 4 |
| Nothing below, rising at 45 degrees | | | | clean 5 | |

- **What follows:** lie so that nothing is needed first; then the closed lid, ironed, with one empty layer; the thin lid on walls where time or filament counts; walls with nothing joined only below faces nobody sees; never teeth on a face that shows, never ribs. Ironing matters: the same lid not ironed was very hard to take off.
- One sample of each on one printer: a difference of one point means little.
- The notes at `belowDefaults`, `below.ts` and `belowStand.ts` no longer say that nothing was printed. Still not printed: a lid made by the app below a real part, its ties and feet, and any layer height but 0.12 mm.

### 2026-12-31, the closed lid for real parts

- `lidSupport.test.ts`, made-up shapes: the lid is one closed body below all that hangs and keeps its room sideways; it ends where a layer ends and exactly one layer stays empty for 0.08, 0.12, 0.16 and 0.2 mm layers, two first layers and six heights, also for a face that lies exactly on a layer; a strand 0.1 mm wide between the middles of two cells is counted; none where nothing hangs, below a face rising at 45 degrees, or too low; what hangs over the part itself is left and counted; nothing below what is painted red; a tall narrow post gets a foot.
- The thin lid on walls: no cell of it begins in the air (each goes on, in its lowest layer, into a neighbor that begins no higher); it is 1.2 mm thick below a flat skin and deeper below a steep one; a small post and a low lid stay a block; it is a second closed body with the same top and less than 0.4 of the volume. The choice between the two, and the offer for a lid that would add more than two hours, each have a test.
- A plate 40 by 20 mm on a leg of 4 by 4 mm, 46 mm high: it needs a foot and is named, and with the smooth support by itself, asked for, or on thin walls, what is said of it and what it needs are the same. With a joined foot no cell of the support lies over the foot or within its room sideways, and the foot still counts for how the part holds.
- Switched off, the row stays (`can`) for a model that is not cut, for a part of which only faces that show hang, and where Bambu Studio makes the support; a block of which nothing hangs has no row. `tiltFoot.test.ts`: a figure tilted onto a foot has the row, keeps its foot when the support is chosen, and nothing of the support stands where the foot is.
- The two older tests ask again what they asked before: a bare part on a thin leg is named (`figure.test.ts`), and on the list of several files a part with nothing chosen gets nothing of ours (`sheetParts.test.ts`). The hollow support is asked for with value 5 there; value 1, the smooth support, is checked beside it: it is in the file and the part is still named.
- A full run of all checks on GitHub (started by hand for the branch) found two browser tests that did not know the support that comes by itself. `tower-use.spec.ts`: the saved file of a whole figure has its smooth support as a part of its own, counted apart from the figure and the rings of the tower. `one-check.spec.ts`: a leg that begins 8 mm in the air has the support below it, so the check is good; switched off, the leg is named as before, and the rest of the test goes on from there. A third failure of that run, `phone-3d.spec.ts` (a button of the paint step covered on a phone), fails the same way on main and is not touched here.
- In the written file: made by itself where the slicer makes none, also without hidden faces; not with Bambu Studio's support or when switched off; asked for, the object has `enable_support` 0 and only the lid has `ironing_type` top.

### 2026-12-31, the app's lid below real parts: sliced, NOT PRINTED

Private models, built by the same code as Print with "Ours, smooth" and nothing else chosen, sliced in Bambu Studio and read layer by layer with `readLayers` and `readBelow`. Nothing of this was printed.

| Part | Printer, layers | Without support | With the lid | Lid joined to the part (before) | One / two / three empty layers | Thin lid on walls |
|---|---|---|---|---|---|---|
| Hair part 1 | X2D, 0.12 mm | 23 min, 2.3 g | 39 min, 3.7 g | 0.00 mm² (0.6) | 1 / 12 / 21 % | 34 min, 3.2 g |
| Hair part 1 | X2D, 0.08 mm | not sliced | 54 min, 3.7 g | 0.00 mm² | 0 / 5 / 12 % | |
| Hair part 1 | X2D, 0.2 mm | not sliced | 28 min, 3.6 g | 0.00 mm² | 5 / 27 / 21 % | |
| Hair part 2 | X2D, 0.12 mm | 43 min, 8.7 g | 72 min, 11.8 g | 0.00 mm² (5.4) | 30 / 34 / 13 % | 79 min, 12.1 g |
| Hair part 2 | X2D, 0.08 mm | 59 min, 8.6 g | 97 min, 11.7 g | 0.00 mm² (8.5) | 20 / 31 / 16 % | |
| Hair part 2 | X2D, 0.2 mm | 31 min, 8.7 g | 50 min, 11.6 g | 0.00 mm² (2.3) | 43 / 33 / 8 % | |
| Hair part 3 | X2D, 0.12 mm | 66 min, 12.6 g | 191 min, 23.5 g | 0.00 mm² (8.2) | 3 / 14 / 22 % | 151 min, 19.8 g |
| Hair part 3 | X2D, 0.08 mm | not sliced | 283 min, 23.7 g | 0.00 mm² | 2 / 7 / 12 % | |
| Hair part 3 | X2D, 0.2 mm | not sliced | 125 min, 22.9 g | 0.00 mm² | 8 / 31 / 25 % | |
| Whole figure 1, tilted | H3C, 0.12 mm | 141 min, 45 g | 369 min, 78 g | 0.00 mm² (7.0) | 1 / 51 / 38 % | |
| Whole figure 2, tilted | H3C, 0.12 mm | 137 min, 47 g | 470 min, 92 g | 0.00 mm² (11.3) | 1 / 28 / 48 % | |
| Whole figure 3, tilted | H3C, 0.12 mm | 118 min, 32 g | 251 min, 49 g | 0.00 mm² (5.8) | 2 / 48 / 31 % | |
| Whole figure 4, tilted | H3C, 0.12 mm | 114 min, 34 g | 304 min, 63 g | 0.00 mm² (8.7) | 1 / 25 / 54 % | |
| Whole figure 5, tilted | H3C, 0.12 mm | 231 min, 62 g | 523 min, 95 g | 0.00 mm² with its points joined, 4.2 without (39) | 5 / 31 / 25 % | |
| Whole figure 6, tilted, points joined | H3C, 0.12 mm | 134 min, 37 g | 220 min, 50 g | 0.00 mm² | 20 / 64 / 5 % | 248 min, 51 g |

- **No support of the slicer in any of them** (0 mm of support line). On the hair parts nothing of the part begins in the air over the lid; on the whole figures 0 to 6 small pieces do (0.5 to 2.9 mm² together on a figure), with the empty layers below them.
- **Where the specks came from:** the lid took its height from the underside at the middle of each cell. Shown by slicing each change alone on the three hair parts: the lowest of the whole cell with the old height rule gave 0.00 mm² on all three; the height counted in layers with the middles only still gave 1.8, 13.4 and 26.5 mm². Both together are in the app now.
- **How far sideways:** the free room and half a line (0.475 mm) gave 0.00 mm² in all nine hair slices. The free room alone (0.25 mm) gave 0.00 in seven and 0.01 mm² in two, and keeps the lid a little closer below a rising skin.
- **The price below a skin that rises:** the lid stands lower there than before. Below a skin rising at 15 to 35 degrees the room from the lid to the skin right above it was up to two layers on 65 to 81 % of the lid; now it is up to three layers on 62 to 81 %. Below a flat skin it is one empty layer, as before. The rated samples had one empty layer below a flat skin and two below a round one (rated 5 / 3).
- **One whole figure still had 4.2 mm² joined in seven specks.** Its points were doubled along seams (656,027 points at 554,616 places), as the private script handed them over, and Bambu Studio then changes some layers by itself. With the points that lie at one place joined into one: 0.00 mm². The file builder joins such points itself now (see the change note about points at one place).
- **What hangs over the part itself has nothing below it**, as the row says: 3 to 121 mm² on the hair parts, 273 to 754 mm² on the whole figures, where 6 to 32 small places begin in the air (8 to 29 mm² together).
- **The sixth whole figure, which Bambu Studio did not slice** ("Object can't be printed for empty layer between …", also upright, at 0.2 mm and without the lid): its points were doubled along seams, 1,346,895 points at 556,306 places, as the private script handed them over. Bambu Studio then cannot close the outlines of some layers. With the points that lie at one place joined into one it slices. The other five carry 15 to 18 % doubled points and slice.
- **Where the time goes:** into the line round the lid, not into what fills it. Filled solid: 8 minutes more on hair part 2. A thinner closed top: 3 minutes less. The same lid at 0.2, 0.12 and 0.08 mm layers added 20, 30 and 42 minutes. `lidCost` is fitted to these ten lids: grams within 5 %, minutes within about a third.
- **Tried and not kept:** a lid with a smooth outline in place of steps of 0.25 mm. It saved 3, 5 and 30 minutes on the hair parts and 38 on a whole figure, but left 1.6 to 2.8 times as much of the lid unprinted in thin places. It would need a print of its own.
- **The thin lid on walls against the block**, minutes added on hair parts 1 to 3: 12 against 16, 35 against 28, 85 against 125; on whole figure 6: 113 against 86. It is quicker below a narrow, tall lid and slower below a wide one, where its walls are more line than the outline of the block. Walls every 4 mm both ways were slower (12, 40, 98 on the hair parts); walls 6 and 8 mm apart were quicker on hair part 3 (84 and 78) but 4 and 1 pieces of the lid then began in the air. Its estimate is fitted to the three hair parts only: minutes within 11 %, grams within 9 %.
- **What Print offers on the whole figures now**, not made by itself: figures 1 to 5 would add 261, 388, 147, 253 and 313 minutes by the estimate (sliced: 228, 334, 133, 190, 292), and 583, 347, 371, 275 and 754 mm² hang over the part itself. Figure 6 is below two hours by the estimate (105 minutes; sliced: 86) and gets the lid by itself.

### 2026-12-31, layers that change in height

Read from the saved file, nothing sliced: the top of the support and the file's own list of layers, for a part on a leg with its underside 12.00 to 12.96 mm up in steps of 0.04 mm (25 heights).

| Layers | Before: heights with no empty layer | Now |
|---|---|---|
| 0.12 mm, following the shape | 10 of 25 | exactly one empty layer at all 25 |
| 0.16 mm, following the shape | 5 of 25 | exactly one at all 25 |
| 0.2 mm with "Faster" | 8 of 25 | exactly one at all 25 |
| 0.12 mm, chosen by the app | 2 of 5 | exactly one at all 5 |
| Underside rising one in ten, and a round one, at 0.12, 0.16 and 0.2 mm "Faster" | no empty layer at places of the rising one at 0.12 mm (the others were not tried before the mend) | one at least at every place, four at most where the underside rises within a step |
| 0.12 mm even, by color in one object with a part of finer layers | 1 of 8 | one to three at all 8 (room of the thickest layer) |

- **Sliced with Bambu Studio 2.9.2, not printed**, three made-up parts with the mend: flat at 12.04 mm with 0.12 mm following the shape, round from 12.52 mm with 0.2 mm "Faster", rising from 12.08 mm with 0.16 mm. Joined places: 0.00 mm² in all three. The flat one as it was before the mend: 93.33 mm² joined, so the fault was real in the slice, not only in the reading. In the flat one the slice has the support's ironed top in the layer up to 11.8 mm, nothing over it up to 12.0 mm and the part's bridge in the layer up to 12.2 mm: one empty layer of the 0.2 mm the list gives.
- **Known of the check after slicing** (`readBelow`, not changed here): it counts the empty layers by the usual layer height, so with thicker layers it says "two" for one empty layer of 0.2 mm in a print of 0.12 mm. What it says of joined places is right.
- `lidSupport.test.ts`, "and layers that change in height": five tests read the empty layers from the layer list and the triangles of the saved file, piece by piece of the support's top. They and the test of the distance are red on the code before the mend. One more test and `ownSupportWords.test.ts` cover the button for the hollow support.
