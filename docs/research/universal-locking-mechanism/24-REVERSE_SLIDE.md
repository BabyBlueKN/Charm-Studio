# 24. Push out to lock

**LK-01, research only, drawn by Codex; reviewed by Claude on 18 December 2026.** Nothing sliced or printed. Codex could not run Python in its sandbox, so Claude ran [the solid checks](cad/reverse_check.py) and [the export](cad/reverse_plate.py): every part one valid solid, no unwanted overlap at any step, 4.0 travel, closed print files. **Claude's review:** it works in the CAD, but it is the largest lock so far (9.65 beyond the rim, 24.8 along it, four parts) and it keeps plate 17's arm channels, which the owner has since asked to remove. Not recommended to print before [plate 19](25-RIGID_COVER.md) and [plate 20](26-HALF_TURN_KNOB.md).

![The red button pin moves right while the gold bolt moves left](figures/reverse.png)

Push the button away from the stamp to lock. Pull it back toward the stamp to open. The two tracks run side by side, 8 mm apart. A short flat bar turns on a post between them. One end takes the pin on the button, the other takes the pin on the bolt. Short slots let the pins slide a little as the bar turns. This adds one loose part to [plate 17](22-SNAP_COVER.md). It avoids a second slide and a second set of sloping grooves.

The button has a notch at each end of its run. A spring in the cover should click into each notch. Two wide lips hold the button down. The button and cover trap the bar on its post. The bar traps the bolt by its pin. A hard push on the bolt can drive the button back if the click gives way.

## How to put it together

1. With the disc out, feed the bolt tail first from inside the ring. Its pin points up through the tall, narrow part of the window. Draw the nose back until it is 1 mm clear of the opening.
2. Drop the bar over the middle post and the bolt pin. The free end points toward the stamp.
3. Slip the button up into the cover from below. Slide it to the end nearest the stamp. Its pin points down.
4. Line up that pin with the free slot. Press the cover straight down until both hooks catch. Repeat at the other two sites. Check that all three noses draw clear before putting in the disc.

The ring, bar and bolt lie flat, pins up. Turn the button and cover face down. The hooks and click spring bend within the layers. The aim is a 0.4 mm nozzle, no glue and no supports. Check the short bridges over the window and under the click spring.

## What the sums say

[C] calculated from the plan, in mm. [E] rough estimates. The old figures come from [plate 17's checks](data/cartridge.json).

| [C] | Plate 17 | Reverse |
| --- | ---: | ---: |
| Along the rim | 21.6 | 24.8 |
| Past the 5 mm rim | 4.39 | 9.65 |
| Height to top of grip | 7.7 | 10.6 |
| Button travel | 5.17 | 4.0 |
| Bolt travel with pins centred | 3.1 | 4.0 |
| Bite into stamp | 2.65 | 2.65 |

[C] At nine points the pins move equal distances in opposite directions. The bar turns from +26.6 to -26.6 degrees. The bolt keeps plate 17's 4 mm nose and the same three notch sites on the 45 mm disc. The main window is 4.3 wide by 2.36 high, with a 2.3 wide extra slot above for the pin. The guides allow 0.15 each side, the pin joints 0.10. Each lip covers 1.35 of the button.

[E] With friction set to 0.30 and plastic stiffness to 2,000 MPa, allow about 1.8 N at the button per 1 N held at the nose, plus about 2.8 N to leave a click. The click spring bends 0.17 mm at about 1.26% strain. Pressing both hooks in once takes about 1.35 N at 0.52% strain. There is no return spring. These sums leave out rough spots, tilt and wear.

## Still to check

Run [the solid checks](cad/reverse_check.py) before [export](cad/reverse_plate.py). The checks sample the fit with the old disc, the assembly steps with the hooks bent in, and nine positions with the click held clear between stops. Export checks for holes in each mesh and draws the CAD views.

The main cost is the extra width outside the rim. Play in the three joints can use up part of the 4 mm stroke. On a print, first measure whether at least 3 mm remains and the disc passes freely. Try both clicks with one hand, turn the ring over, and check for drag, loose parts, cracked pins and a cover that lifts. Fit on other cutter shapes is unknown.
