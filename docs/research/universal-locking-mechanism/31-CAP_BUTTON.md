# Plate 26: plate 24's slide with a wide cap on the button

18 December 2026. The owner: make the button wider to operate without widening the housing, with the button sandwiched with the cover. Plate 25 (Codex's push bolt) was dropped in its favour. A first version snapped the cap on with two tongues; the owner asked instead for a completely solid cap, glued to the button. Designed and checked by Claude; not printed.

Marks: **[C]** calculated from the CAD, **[E]** estimated, **[A]** assumed. Lengths in mm.

![Plate 26](figures/cartridge6.png)

## What it is

Plate 24's slide ([29-SLIDE_V5.md](29-SLIDE_V5.md)) unchanged except the button's top: its grip now stops at a shoulder 0.1 above the cover, and a post 1.4 wide runs the button's full length above it. A **cap 9.1 wide and 11 long** [C] is glued onto the post and slides with it, 0.2 above the cover. The cover is sandwiched between the cap above and the button's flanges below. The housing is the same size as plate 24's: 20.1 along the rim, 5.2 beyond the 5 mm rim [C]. The cap's top, with its three low ribs, is 7.65 above the rim's face [C], the same as plate 24's button.

- **The cap is solid**, with no openings in its top (the owner's choice, 18 December 2026). Underneath, a shallow blind socket 0.6 deep fits over the post's top with 0.1 around it and 0.05 above it, for glue: about 21 mm² of glued surface [C]. Glue for PLA (for example a cyanoacrylate, "super glue") on the post's top only; keep it off the cover and the slot.
- **Pressing down** on the cap rests it on the button's shoulder (0.1 below), not on the cover (0.2 below), so pressing drives the button and does not drag on the cover [C].
- **Printing:** cap flat on its underside (the socket opens onto the bed); button upside down on its post's top, with a small brim (every overhang 45 degrees or a 0.4 step); rim, cover and bolt as plate 24.

## Checked in the CAD **[C]** ([data](data/cap6.json))

- Every part one valid solid; both new print files closed.
- From shut to open (17 places): the cap clears the cutter by 0.2 (the tall wall included), the cover by 0.2 and the bolt; the button clears the cutter, the bolt and the cover except where the click presses; the cap stays within the housing's length at both ends.
- Cap on the post: 0.05 apart all round (the glue gap), nothing overlapping; it goes straight down onto the post over the installed button, cover and cutter without touching.
- Pushed 0.15 either way along the rim the cap drives the post; pressed down 0.15 it rests on the shoulder and stays 0.05 clear of the cover.

**Sliced** for the A1 in **PLA Tough+** (the owner's choice from 18 December: PETG came out stringy and not crisp): success, **26 minutes, 4.19 g, no warnings** [C, Bambu Studio's prediction].

## Watch points

- **Plate 24's cover snap in PLA Tough+:** its end walls bend about 3.2 % once going in [E, estimated for PETG]. PLA Tough+ is stiffer; if a wall whitens or cracks, that is the cause, and the walls need lengthening or a smaller hook.
- The glue joint holds the cap; how well depends on the glue and on clean, dry parts. It cannot be taken apart afterwards.
- The upside-down button stands on its post's top (1.4 by 8): it needs its brim.


## Owner's result (18 December 2026, printed in yellow PLA Tough+) [M]

- The housing cover held better than before, but still printed poorly: its two short walls were joined to only one long wall. The owner wants the cover one solid piece.
- The click that holds the button open or shut seemed gone: the button slid freely with nothing stopping it. (Cause found afterwards: plate 24's bump reaches only 0.13 into the button's notches after the 0.1 gap [C], against 0.3 on plate 17, which clicked.)
- The cap could be 1 mm thicker.

Fixed in [plate 27](32-GLUED_COVER.md).
