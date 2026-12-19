# Plate 26: plate 24's slide with a wide cap on the button

18 December 2026. The owner: make the button wider to operate without widening the housing, with the button sandwiched with the cover. Plate 25 (Codex's push bolt) was dropped in its favour. Designed and checked by Claude; not printed.

Marks: **[C]** calculated from the CAD, **[E]** estimated, **[A]** assumed. Lengths in mm.

![Plate 26](figures/cartridge6.png)

## What it is

Plate 24's slide ([29-SLIDE_V5.md](29-SLIDE_V5.md)) unchanged except the button's top: its grip now stops at a shoulder 0.1 above the cover, and a post 1.4 wide runs the button's full length above it. A **cap 9.1 wide and 11 long** [C] snaps onto the post and slides with it, 0.2 above the cover. The cover is sandwiched between the cap above and the button's flanges below. The housing is the same size as plate 24's: 20.1 along the rim, 5.2 beyond the 5 mm rim [C]. The cap's top, with its three low ribs, is 7.65 above the rim's face [C], the same as plate 24's button.

- **The snap:** two tongues beside the cap's slot, cut free by slits, bend sideways in the cap's own plane (along its printed layers) as the cap is pressed on, and spring back under a barb on each side of the post. The barbs sit in small pockets in the cap's top. Each tongue bends about 1.9 % once [E]. The cap cannot be pulled off without spreading the tongues.
- **Pressing down** on the cap rests it on the button's shoulder (0.1 below), not on the cover (0.2 below), so pressing drives the button and does not drag on the cover [C].
- **Printing:** cap flat on its underside; button upside down on its post's top, with a small brim (every overhang 45 degrees or a 0.4 step); rim, cover and bolt as plate 24.

## Checked in the CAD **[C]** ([data](data/cap6.json))

- Every part one valid solid; both new print files closed.
- From shut to open (17 places): the cap clears the cutter by 0.2 (the tall wall included), the cover by 0.2 and the bolt; the button clears the cutter, the bolt and the cover except where the click presses; the cap stays within the housing's length at both ends.
- Cap and post together: 0.05 apart, nothing overlapping. With its tongues bent, the cap goes onto the post over the installed button, cover and cutter without touching.
- Held: lifted 0.2 the cap catches on the barbs; pushed 0.2 either way along the rim it drives the post; pressed down 0.15 it rests on the shoulder and stays 0.05 clear of the cover.
- Each tongue bends 0.33 at its barb against the 0.20 needed (0.24 at the barb's end nearest the root).

**Sliced** for the A1 in **PLA Tough+** (the owner's choice from 18 December: PETG came out stringy and not crisp): success, **26 minutes, 4.15 g, no warnings** [C, Bambu Studio's prediction].

## Watch points

- **Plate 24's cover snap in PLA Tough+:** its end walls bend about 3.2 % once going in [E, estimated for PETG]. PLA Tough+ is stiffer; if a wall whitens or cracks, that is the cause, and the walls need lengthening or a smaller hook.
- The cap's tongues are 0.7 wide: about two lines of a 0.4 nozzle.
- The barbs hold the cap by 0.2 [C]: enough for sliding, not for prying.
- The upside-down button stands on its post's top (1.4 by 8): it needs its brim.
