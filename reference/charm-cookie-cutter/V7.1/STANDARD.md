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

The PETG handle is the same solid as V7, so handles already printed fit V7.1 stamps. The recess is the same solid as the printed test receiver number 3.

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
- **Open for V7.1F:** a printed handle, its glued joint, and the thinnest backing that stays stiff.
- Source: [v7.1-wedge.json](../../../packages/defaults/research/v7.1-wedge.json), compiled with `WEDGE=v7.1` by [compile_wedge.py](../../../packages/kernel/research/v7/compile_wedge.py). Run [wedge_check.py](../../../packages/kernel/research/v7/wedge_check.py) the same way. The flat handle comes from [compile_flat.py](../../../packages/kernel/research/v7/compile_flat.py).
- Saved V6.0, V6.1 and V7 projects keep their revision and rebuild their own parts. To move a saved set to V7.1, switch its twist lock off and on.
