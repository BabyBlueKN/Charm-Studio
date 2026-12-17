# The lock module: a slider printed in place, in a part you can swap

> **Turned down by the owner on 17 December 2026, before printing:** its springs and slits lie open on both faces. Kept as a record. Next: [four locks on one plate](15-FOUR_LOCKS.md).

17 December 2026. Drawn after [plate 8](TEST_SHEET_8.md) failed. The owner asked to see a printed-in-place mechanism, was concerned that it could not be serviced, and asked for other modular designs.

Marks: **[C]** calculated, **[E]** estimated, **[T]** found by the owner by hand. Lengths in mm. Nothing here has been printed.

## The idea

![The module, its parts, and in the cutter](figures/module-3d.png)

- **The slider is printed already inside a small frame.** Slider and button are one piece, so no button can come off. No glue, nothing to assemble.
- **The frame, with the slider in it, clicks into an opening in the cutter's rim.** If it wears out or breaks, you print a new module of about 0.4 g and keep the cutter.
- **The nose is the same as on plates 5 to 8,** so stamps already printed fit. The disc files of those four plates are identical.

Printing the slider straight into the cutter was considered and set aside: the cutter lies with its pressing face on the bed, so a raised button is impossible there, the nose would have to be printed over air, and a worn lock would cost the whole cutter.

## How it works

![Shut, open, and cut across the slider](figures/module-section.png)

- **A fixed spine runs through the slider.** Its two ridges sit in grooves inside the slider, so it can only move in and out. Solid stops end its way at both sides.
- **Two springs carry a bump each.** Shut, the bumps sit behind the slider; open, in front of it. Each spring runs forward, turns, and comes back.
- **The same push in both directions.** Plate 8 jammed because the push along the slide turned its springs into the hill. Here the turn is placed so that this effect nearly cancels. It would jam only if the push along were over 40 times the push sideways; the ramps give 1.6, or 2.2 with sticky plastic **[E]**.
- **Shut, the springs press the slider against its stop and down onto the spine,** which should take up the play.

| Estimated | To open | To shut |
|---|---|---|
| Push over the click | 3.7 N **[E]** | 3.5 N **[E]** |
| Push while gliding | 1.0 N **[E]** | 1.0 N **[E]** |
| Bending of the springs | 1.25 % **[E]** | 1.32 % **[E]** |

## Putting it in and taking it out

Slide the lock open. Tilt the module's front up by about 18 degrees, put its back edge under the outer edge of the opening, and press the front down until both hooks click. To take it out, push both hooks inwards with a toothpick through the two small slots, and lift the front. The path was searched in steps in the CAD and is free **[C]**. Pushing the button outwards loads solid plastic, not the hooks.

## What was checked

[data/module.json](data/module.json), [data/coupon9.json](data/coupon9.json) **[C]**: frame, slider and cutter are sound solids; no overlap as printed, gaps of 0.2 mm or more; nothing in the opening when open; nose and stamp do not collide; the slider cannot pass its stops or be lifted off the spine. In the sliced layers that were looked at, all gaps stay open and there are no supports.

## Against it

- **Printed-in-place gaps can fuse,** or come out loose. That is the first thing the test shows, with three gaps.
- **Part of the opening beside the button shows,** about 2 mm at one end, and slits beside it. Crumbs can get in. It is open on both sides for rinsing, and the module comes out.
- **Open, the slider has a little play,** up to about 0.5, because it cannot be printed pressed against its stop. Shut should be tight.
- **The springs bend more than the 0.79 % estimated for frequent use.** They may tire. Then the module is replaced.
- **The rim stands out more:** 3.6 past a 7 mm rim, 2.75 on plate 8. It is 17.5 wide. How many cutter shapes it fits has not been worked out again.
- **The cutter's wall has a notch** of 5.7 by 3.2 at the pressing face, where the nose passes.

## Other modular ways

![Four ways to hold a module](figures/module-ways.png)

| Way | For | Against |
|---|---|---|
| **1. Clicks in** (drawn) | no tools, no glue, nothing to buy | hooks must fit well |
| 2. Two small screws | strongest, easy to service | metal parts that can get loose and lost; wider rim |
| 3. Clamp over a plain rim | the cutter needs only a window | stands proud of the face you press on; weak grip |
| 4. Slides in along the rim | strong in both directions | needs twice the length, so it misses small and wavy cutters |

Ways 2 to 4 are sketches only. **Way 1 is recommended.** Way 2 is the fallback if the hooks do not hold: the same module, with two ears for screws.

## Test plate 9

![The test piece](figures/coupon9.png)

X2D, 0.4 mm, PLA Tough+: **24 minutes, 3.5 g, no warnings** ([data/coupon9-slice-x2d.json](data/coupon9-slice-x2d.json)). One short piece of rim and six modules, no stamp. Steps: [test sheet 9](TEST_SHEET_9.md).

Drawn by `cad/module.py`; checked by `cad/module_check.py`; plate by `cad/module_coupon.py` and `scripts/slice-coupon.ts module x2d`; pictures by `cad/module_figure.py` and `cad/module_ways.py`. Dimensions: [data/params.json](data/params.json), under `module`.
