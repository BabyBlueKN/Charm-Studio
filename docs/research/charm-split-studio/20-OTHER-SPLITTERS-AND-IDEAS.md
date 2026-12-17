# 20. Rivlo3D and other splitters: what they do, and ideas for Charm

Accessed 2026-12-16. Same rules as the rest of this package: public pages and normal use only, no copying of code, artwork, words or layout, no user files uploaded, nothing bought.

Tags: **O** seen by us in the running tool, **D** stated in the tool's own help or terms, **C** vendor or press claim, not checked, **I** our inference, **P** proposal for Charm. No printed part and no exported file was checked, so nothing here says how well any of them cuts.

## What was looked at

| Tool | How | Depth |
|---|---|---|
| [Rivlo3D](https://rivlo3d.com) (formerly Split3MF) | Tour, its own demo model, start of each main tool, terms, prices | One split and one reassembly run. Connectors, printer fitting and border smoothing: settings seen, not run |
| [Multipart3D](https://multipart3d.com) | Its own demo model | One feature detached |
| [PrintPal](https://printpal.io/tools/3d-model-splitter), [SupaVoxel](https://supavoxel.com/tools/stl-splitter), [stl-splitter.com](https://stl-splitter.com), [stlsplitter.com](https://stlsplitter.com), [SpliceSTL](https://splicestl.com/stl-splitter), [SculptChat](https://sculptchat.com/split-3d-model), [Hi3D](https://hi3d.ai/split-for-3d-printing) | Public pages | Claims only |
| Split3r ([3D Printing Journal](https://3dprintingjournal.com), exact article address not kept), [ModelSplitter](https://www.voxelmatters.com/modelsplitter-splits-3d-models-into-parts-and-shows-you-how-to-put-them-back-together/) | Press | Claims only |

**Limit on Rivlo3D.** Its terms (updated 2026-11-18) forbid automated access beyond normal use, and copying or reverse engineering its features or processing logic to build a similar service (D). We made a short visit at a visitor's pace with a browser driven by the assistant, and did not look at its code or network traffic. Do no further hands-on work there without the operator's written permission. The ideas below are needs that several tools or our own research already show; Charm's design and methods are its own. This is not legal advice.

## Rivlo3D, step by step

| Step | Seen | Tag |
|---|---|---|
| First visit | Opens in the editor. A nine-page tour, one short film for each tool, can be skipped | O |
| Getting started | Drop a 3MF, OBJ or STL, or open a demo model. Warns that files over 10 MB may be slow or fail | O |
| Finding tools | Grid of picture buttons, always in the same place: split by colour, assemble, fit to printer, paint, size and position, repair and simplify, connectors, smooth boundary. Mesh edit is marked in progress | O |
| Choosing a region | Pointing at a colour outlines it. A click makes the rest see-through and shows the new inner surface **before** cutting | O |
| Splitting | One button or the space bar. The belly went to its own plate, with one undo step | O |
| Result | A badge shows time, filament used and filament thrown away. It went from 9 h 16 min and 114 g thrown away to 3 h 2 min and 26 g. These are the tool's own estimates, not checked in a slicer | O |
| Details of the estimate | By plate and by colour, number of filament changes, a layer slider | O |
| Cutting by hand | Flat plane with handles, position and tilt; two more tools with drawing icons, not tried | O |
| Closing the cut | Five methods with technical names, plus an interlocking one for paying users | O |
| Joints | Click a cut face to place a peg and its socket; wheel changes the size; three shapes, three methods, gap in mm, a "fit test piece" | O (settings only) |
| Fitting a printer | Long printer list, margin 5 mm, numbers on both cut faces, one joint for each 40 cm² | O (settings only) |
| Putting together | One click returned both parts to their places. Splitting by colour then asked for a conversion to one mesh | O |
| Jagged colour edge | Separate tool that smooths the border before splitting | O (settings only) |
| Price | Free with adverts. Pro is US $15 a month or US $130 a year. Pro tools can be tried, but downloading the result needs Pro | O, D |
| Where files are processed | Not clearly stated in the part of the privacy page we read | not verified |

**Why it feels easy (I):** something moves on the first screen; the demo removes the need for a file; one line near the model always says what to click next; the result of a click is shown before it is final; the reward (hours and grams) is visible all the time.

**Where it is weak (O, I):** names such as "Winding fill" ask the user for a decision the program should make; adverts and an upgrade banner sit in the work area; the demo films cover the model while pointing at a button; payment is asked for at the download; after assembling, another tool stops working until a conversion.

## Multipart3D

- Click a raised feature: the selection stops at the crease around it. Shift-click adds or removes, a brush corrects it, and a slider changes the angle, with an automatic setting (O). On the demo one click chose 71 faces and Detach made a 20 x 2.6 x 7.2 mm part (O).
- The part list shows size and a tick when the part fits the printer (O). The tool window covered most of the model (O).
- A flat cut can be limited to a rectangle or circle (C). Seven kinds of joint, and paint kept on export (C). Free for any use (D), files stay on the computer (C).

## Feature by feature

"yes" needs its tag: O seen, C claimed. "-" means not found, not "missing".

| Feature | Rivlo3D | Multipart3D | ModelSplitter | SpliceSTL | PrintPal | Charm plan |
|---|---|---|---|---|---|---|
| Flat cut | O | C | C | C | C | built as a module, not yet merged, not in the app |
| Cut limited to one place | - | C | C | - | - | same module |
| Curved cut | by colour O | by crease O | C | drawn seam C | - | tested (S1) |
| Split by colour | O | C | - | - | - | phase 6 |
| Pick a feature by its crease | - | O | - | - | - | phase 6 |
| Smooth a jagged border first | O (settings) | - | - | - | - | phase 6 |
| Cut surface shown before cutting | O | - | - | - | - | phase 5 |
| Fewest parts for a printer | O (settings) | planned C | C | C | C | phase 7 |
| Time and filament saved | O | - | - | - | - | phase 8, checked by the slicer |
| Chooses a split that prints better | - | - | - | - | - | **phase 8** |
| Pegs, magnets, dovetails | pegs O | C | C | C | C | phases 4 and 9 |
| Fit test piece | O (button) | - | - | - | - | phase 4 (S3) |
| Numbers on cut faces | O (settings) | - | C | - | - | phase 7 |
| Assembly sheet | - | - | C | C | - | phase 7 |
| Parts with names | - | - | - | - | - | phase 6 |

Still open ground: nobody we found chooses a split by how it prints and proves it with a slicer, names the parts, or refuses a bad cut and shows the place.

## Ideas for Charm, best first

| # | Idea (P) | Seen in | Own twist | Phase |
|---|---|---|---|---|
| 1 | **Show the cut surface before cutting** | Rivlo3D | Also mark thin spots and crossings in place, with "Cut here" off until the eight checks pass | 5 |
| 2 | **Always show what you gain** | Rivlo3D | Before and after side by side, labelled "our estimate" or "Bambu Studio", and say so when splitting is worse | 8, label from 3 |
| 3 | **Click a feature, it grows to its crease** | Multipart3D | Two buttons, *More* and *Less*, instead of an angle | 6 |
| 4 | **Smooth a jagged border** | Rivlo3D | Offered only when the border is jagged; says how far it moved in mm; never crosses a lock | 6 |
| 5 | **Test piece next to the Gap field** | Rivlo3D, SculptChat | Remember the gap that fitted for each printer and filament | 4 |
| 6 | **One line that says what to do next** | Rivlo3D | Same place in every workspace, words from [10](10-UX-UI-SPECIFICATION.md) | 3 |
| 7 | **Print by colour or all together** | Rivlo3D | One switch, the same parts: a plate for each colour, or all in place for an AMS. Never loses the split | 7 |
| 8 | **Find the narrowest place** | SpliceSTL | Neck, wrist and ankle offered as rings ranked by size and how hidden they are | 5 |
| 9 | **Numbers on hidden faces, tied to a sheet** | ModelSplitter, stlsplitter.com | Names too ("Left arm 3"), only where the wall is thick enough | 7 |
| 10 | **A piece of filament as the peg** | SnapSplit3D, for hinges (D) | 1.75 mm holes for small parts; needs a print test | 4 |
| 11 | **Joint faces in the part's main colour** | Split3r | Avoids colour changes inside the joint | 7 |
| 12 | **Own demo figure** | Rivlo3D, Multipart3D | Our own model with hair, hat and arms, licensed by us | 3 |

**Do not take over:** technical cut methods as a choice, windows over the model, adverts, asking for money at the save button, warnings instead of a file size we have tested, any look, icon, film or wording.

## Sketch: before the cut

```
+------+--------------------------------------------------+------------------+
| Pick |  Click the part you want to take off.            | Hair             |
| Cut  |                                                  | [ More ][ Less ] |
| Draw |        rest of the figure: see-through           |                  |
| Seam |        hair: solid, outlined                     | Edge is jagged.  |
| Find |        new inner surface: striped                | [ Smooth it ]    |
|parts |        thin spot: numbered mark  (1)             | moves 0.2 mm     |
| Fit  |                                                  |                  |
| Joint|                                                  | Joint [2 pegs v] |
|      |                                                  | Gap   0.15       |
|      |                                                  | [ Print a test ] |
+------+--------------------------------------------------+------------------+
| Now: time, filament, lost   After: time, filament, lost   (our estimate)    |
| (1) too thin for a peg, glue works [Show]                  [ Cut here ]     |
+-----------------------------------------------------------------------------+
```

Numbers are illustrations. The bar at the bottom keeps its height, so buttons never move.

## Accept when

- Ideas 1 and 4: on the six private figures the surface shown equals the surface cut, and a smoothed border moves no more than the distance shown.
- Idea 2: the error of our estimate against Bambu Studio is measured and reported before any saving is shown without "our estimate".
- Idea 3: hair chosen with at most two corrections on the six figures.
- Idea 5: the owner prints the test piece and says which gap fits.

None of this has been built or measured yet.
