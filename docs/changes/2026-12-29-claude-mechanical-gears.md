## Changelog

### 2026-12-29 Mechanical: gears

- **Mechanical** has a new button, **Gear**: a wheel with teeth, a ring with teeth inside, or a straight bar with teeth. Choose the number of teeth, the tooth size, the thickness, and straight, slanted or arrow teeth.
- The hole fits a round shaft, one with a flat side, or one with a key. A collar with a screw can hold the shaft.
- **A gear that fits** makes the second gear, says how much slower or faster it turns and how far apart the shafts stand, and puts it on the plate for printing or where the two turn together.
- Gears with few teeth get stronger feet by themselves. Very small teeth, thin feet and pairs that do not go together are said in words.
- The second gear stands right beside a gear in a group too, and one beside a mirrored gear is mirrored with it.
- Gears are exact solids with true involute teeth, also in STEP files. The room between the teeth is a first value, not proven by a print yet.
- Designs with a gear are saved as schema 34. All others are written as before.

## Test results

### 2026-12-29 Mechanical, gears

- 15 pairs from 8 to 90 teeth (wheel with wheel, ring and bar), straight and slanted, are turned through a whole tooth where the app puts them, slanted ones also higher up: they never overlap, and the play is the room they were given, at most 0.02 mm more.
- Other tooth sizes, pressure angles, rooms and arrow teeth too.
- Kernel: wheels, rings and bars with every kind of teeth are one closed solid, with the volume and the outer size of that outline; holes of every kind, collar and screw.
- Design: the sizes of the usual tables, what cannot be made is said in words, saved and opened again.
- The second gear beside one that is turned, in a group, or mirrored with it: wheel, slanted wheel and bar.
- Browser: a gear changed in the panel, a second one where they turn together, one step back, accessibility of the panel.
