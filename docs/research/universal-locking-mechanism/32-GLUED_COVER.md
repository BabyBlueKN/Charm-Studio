# Plate 27: one-piece glued cover, deeper click, thicker cap

> Improved before printing: [plate 29](34-SLIDE_OPTIMISED.md) takes its place as the next print.

18 December 2026. Plate 26 changed after the owner's test of it. Designed and checked by Claude; not printed.

Marks: **[C]** calculated from the CAD, **[E]** estimated, **[A]** assumed, **[M]** the owner's observation. Lengths in mm.

![Plate 27](figures/cartridge7.png)

## What changed, and why

| Owner's finding on plate 26 [M] | Plate 27 |
|---|---|
| The cover's short walls, joined to only one long wall, printed poorly | **The cover is one closed frame**: both short walls join both long walls, full height. It no longer snaps in; it fits its pocket with 0.1 all round [C] and is **glued** there. The pocket's catch notches are gone, and the housing's end walls are 1.2 instead of 1.35, so it is 19.8 along the rim instead of 20.1 [C]. |
| The button slid freely, nothing held it | **Deeper click.** The bump on the cover's click beam now reaches 0.25 into the button's notches after the 0.1 gap, against 0.13 on plates 24 and 26 and 0.3 on plate 17 [C]. Push to pass a click about 3 N, against about 1.6 N before [E: E = 2000 MPa, friction 0.35]. The beam bends 1.4 % [E]. |
| The cap could be 1 mm thicker | **Cap 2.2 thick** (was 1.2), still solid on top. Its glue socket is 1.2 deep (was 0.6), so the post is taller and the glued surface larger. Top of the ribs 8.65 above the rim's face [C]. |

Unchanged from plate 26: the bolt and bolt hole, the rib drive, the button's flanges and ledges, the cap's size (9.1 by 11).

## Checked in the CAD **[C]** ([data](data/cap7.json))

- Every part one valid solid; all print files closed. The cover is one solid.
- Cover: sits on the pocket floor, 0.1 from the pocket's sides; clears the bolt.
- From shut to open (17 places): the cap clears the cutter, the cover (0.2) and the bolt; the button clears the cutter and the bolt; it touches the cover only where the click presses (0.06 mm³ between the ends, nothing at open and shut).
- Cover and button go in together over the bolt; the cap goes straight down onto the post (0.05 glue gap all round).
- Pushed either way the cap drives the post; pressed down it rests on the button's shoulder and stays clear of the cover.

**Sliced** for the A1 in PLA Tough+: success, **26 minutes, 4.59 g, no warnings** [C, Bambu Studio's prediction].

## Watch points

- Glue: a small drop on the pocket's floor at each short end, outside the button's path. Glue that runs inside will stick the button. Once glued, the cover cannot come out.
- The click is firmer by design; plate 17's (0.3) was called "somewhat hard to slide" [M]. If plate 27 is too stiff, the bump can be lowered in steps of 0.05.
- PLA Tough+ prints may come out slightly fuller than the CAD; the cover's 0.1 side gap allows for that.
