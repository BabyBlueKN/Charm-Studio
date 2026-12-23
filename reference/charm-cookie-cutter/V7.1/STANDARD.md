# Handle V7.1 WedgeLock, glued in · 16 December 2026

V7.1 replaces V7 for new matched sets. It changes four things: the recess is 0.10 mm tighter, the handle is glued in, a new set comes without a handle, and there is a flat handle for a stamp with no recess. Everything else in the [V7 supplement](../V7/STANDARD.md) stays in force: dimensions, placement on the pressing balance point, the horizontal standard lock and the print rules. Keep [R23.5](../R23.5/STANDARD.md) for the cutter and all [P1 release gates](../R23.3-P1/Charm_R23_3_P1_Verified_Profile_Standard.md). **Geometry only: no full V7.1 set has been printed, and printing a full set still needs the owner's approval.**

## Why

- **Fit.** The owner printed the three test receivers (15 December 2026). The tight one, number 3, fitted best. V7 asks for the tab underside to move by that 0.10 in a new revision when this happens.
- **Glue.** Every joint held by friction alone came loose with use, including the click handle and the tighter fifth disc. Number 3 with glue held well. Owner's decision, 16 December 2026: "Yes by default it will be glued".

## Changes from V7, in mm

| | V7 | V7.1 |
|---|---|---|
| Tab underside, z | −1.02 | **−1.12** |
| Lowest point of the ramps, z | −1.38 | **−1.48** |
| Rib to tab clearance at the window | 0.10 | **0.00** |
| Hold | Friction | **Glue** |
| Handles per set | One could serve several stamps | **One for each stamp, printed apart** |
| Handle in a new set | Yes | **No** |
| Stamp with no recess | No handle | **Flat handle V7.1F, glued on** |

The 15 mm handle is the same solid as V7, so handles already printed fit V7.1 stamps. The recess is the same solid as the printed test receiver number 3.

## What a new set contains

Owner's decision, 16 December 2026: "by default, a design should not come with a handle, but there should be a toggle to turn on or off the recess hole for the handle as it is a lot more efficient to print a plate with just handle".

- A cutter, and a stamp with the recess. No handle.
- The recess can be switched off. The back of the stamp is then flat.
- The handle can be switched on. It is the kind that fits: V7.1 for a recess, V7.1F for a flat back.
- Handles are printed many to a plate, apart from the sets.

## Flat handle V7.1F, for a stamp with no recess

The owner asked for the same handle with a flat bottom, at the same height when glued, so that the stamp backing can be thinner.

| | mm |
|---|---|
| Shape | The V7 handle cut off at the back face of the stamp: no lugs, no ribs |
| Base | Ø15.00, flat, 177 mm² to glue |
| Height above the stamp | **15.10**, the same as a V7.1 handle in its recess |
| Grip, taper and Ø4 hole | The same as V7 |
| Where it goes | Glued on the pressing balance point, grip horizontal |
| Backing | No recess depth to leave room for. The existing limits for a stamp with no recess apply (1.50 remaining under an engraving) |

[CAD audit](../../../docs/research/v7/flat-audit.json): one valid solid, identical to the V7 handle above the stamp face. **Not printed.** Nothing holds this handle but glue on a flat face, so test one before relying on it. How thin a backing can be before it bends in use has not been tested either. Nothing on the stamp marks where the handle goes.

## Sizes from 12 to 30 mm

Owner's request, 16 December 2026: the size of each kind can go "up and down by 1mm increment and have the handle and hole scaled appropriately".

- The size is the diameter of the recess and of the handle base, in whole millimetres from **12 to 30**. **15 is the standard** and the default everywhere. At 15 both kinds are the released V7.1 parts, unchanged.
- **What scales:** everything seen from above, and the grip above the stamp. The handle stands its own size above the stamp, plus 0.10.
- **What stays the same at every size:** the recess depth of 2.50, the handle depth in it of 2.12, the wedge heights and the clearances. The glue gap and the turn to the stop are therefore the same.
- A stamp and its handle must have the same size. A stamp with a larger recess needs a backing with room for it; the program makes the backing large enough or says that it does not fit.
- [CAD audit](../../../docs/research/v7/sizes-audit.json): all 19 sizes are valid solids, with no overlap when pushed in and 0.106 to 0.122 mm³ of rib overlap at the stop. The kernel test compares the parts the program cuts with that audit. **Only 15 mm has been printed.** Print one handle and its stamp before a plate of any other size.

## Printing handles

Owner's decision, 16 December 2026: all cookie-cutter parts are printed in **Bambu PLA Tough+** for now, instead of PETG for handles and PLA for the rest. The handle "will be printed with high quality setting (using 0.4mm nozzle) up until it reaches the same level as the stamp backing (around 2mm), then it will switch to normal printing".

| | Handle with lugs (V7.1) | Flat handle (V7.1F) |
|---|---|---|
| Nozzle | 0.4 mm | 0.4 mm |
| 0 to 2.12 mm | **0.08 mm layers**, process 0.08mm High Quality | 0.20 mm layers |
| Above 2.12 mm | 0.20 mm layers, process 0.20mm Standard | 0.20 mm layers |
| Infill and walls | 100%, 3 walls | 100%, 3 walls |

2.12 mm is the depth of the handle in its recess, so the change of layer height lies at the back face of the stamp. A design of handles only is saved as one 3MF with these settings. In a set, the handles are in their own file with these settings and the other parts stay geometry only. **No handle has been printed with this recipe or in PLA Tough+.** The test handle was PETG.

## Layers of a stamp for two nozzles

Project lead's decision, 22 December 2026. The height table for an X2D with 0.2 and 0.4 mm nozzles in [R23.5 section 5](../R23.5/STANDARD.md#5-ironed-two-stamp-recipe) was made for a recess of 2.00 mm. The V7.1 recess is **2.50 mm** deep, so there a layer has to end at 2.50 mm. This table replaces the one of R23.5 up to 4.00 mm, for a 4 mm backing with 3 mm raised details. The picture (4.00 to 7.00 mm), line widths, speeds and ironing stay as in R23.5. Stamps with the older 2.00 mm recess keep the table of R23.5.

| Physical Z span | Extrusion height | Layers | Purpose |
|---|---|---|---|
| 0–1.20 | 0.24 | 5 | Rear face, first layer included |
| 1.20–2.50 | 0.26 | 5 | Backing beside the recess, up to its floor |
| 2.50–2.70 | 0.20 | 1 | Closes the recess |
| 2.70–3.60 | 0.225 | 4 | Solid backing |
| 3.60–4.00 | 0.10 | 4 | Transition. Iron exposed backing at Z4 only. |

**Not printed, and not sliced for two nozzles**: the two-nozzle utility that R23.5 section 6 names was not on the computer where this table was made. Check the heights, the closing of the recess and the flow of the 0.4 mm nozzle after slicing with it.

## Gluing (handle in its recess)

1. Print one handle for each stamp.
2. Do not turn the handle in dry first. The first full turn flattens the ribs [estimate from the toolpaths], and the fit is then looser.
3. Put a little glue in the recess, push the handle in on the diagonal and turn it 45° to the stop. The grip is then horizontal. Turning the other way gives the optional vertical position. Once the glue has set, the direction cannot be changed.
4. Keep glue off the pressing face. Let it dry for as long as the glue's maker says.

Not recorded: which glue the owner used, how much, the drying time and the pulling force. Food contact, washing and heat have not been checked for any glue.

## Estimates, not test results

Same clamp model as V7: 58 N nominal at the stop, 23 N on a loose print (+0.15) and 77 N on a tight print (−0.10). On a tight print the ribs already touch when the handle is pushed in, so it may need some force. [CAD audit](../../../docs/research/v7/wedge-audit-v7.1.json).

## Review before the first full set

- **Coupon check:** done for this fit by the owner. The job was made for the A1. The printer, filaments, measurements and pull-off force were not reported.
- **Open:** a stamp printed on the X2D, the first full set, and how the glued joint lasts with washing and use.
- **Open for sizes other than 15, PLA Tough+ handles and the fine-layer recipe:** one printed handle and stamp of each size before a full plate.
- **Open for V7.1F:** a printed handle, its glued joint, and the thinnest backing that stays stiff.
- Source: [v7.1-wedge.json](../../../packages/defaults/research/v7.1-wedge.json), compiled with `WEDGE=v7.1` by [compile_wedge.py](../../../packages/kernel/research/v7/compile_wedge.py). Run [wedge_check.py](../../../packages/kernel/research/v7/wedge_check.py) the same way. The flat handle comes from [compile_flat.py](../../../packages/kernel/research/v7/compile_flat.py).
- Saved V6.0, V6.1 and V7 projects keep their revision and rebuild their own parts. To move a saved set to V7.1, switch its twist lock off and on.
