# Plate 22: the slide and the knob made compact, on one ring

18 December 2026. The owner: make plate 19 (slide) and plate 21 (knob) as compact as possible without losing function, put both on one round cutter with half the housings each, and add a knob with a recessed cross slot.

Marks: **[C]** calculated, **[E]** estimated. Lengths in mm. Not printed.

![The ring](figures/coupon22.png)
![The knob, both heads](figures/knob3.png)

## What changed

**Slide (cart4.py), from plate 19:** cover end walls 0.9 → 0.75 (they are the snap springs; thinner bends easier: 2.3% strain, press in about 6 N), cutter walls at the ends 1.2 → 1.0, wall behind the bolt 1.4 → 1.2. The button, its 5.2 travel and the rib drive are unchanged: shorter would mean a steeper rib, and steeper binds.

**Knob (knob3.py), from plate 21:** cover end walls 0.9 → 0.75, room behind the springs 0.5 → 0.45, cutter walls 1.2 → 1.0, cover rails 0.8 → 0.7, wall behind the bolt 1.4 → 1.2. Knob, springs and click unchanged (about 41 N mm to turn out of a click [E]).

**Cross-slot knob, the owner's variant:** the same knob without the grip; its top 0.2 below the cover's top, with a cross slot (1.1 wide, 4.0 long, 2.0 deep, a cone for a Phillips tip) for a Phillips or flat screwdriver. A small notch on its edge points at the stamp when shut. It fits the same housing and cover, so either knob goes in any knob housing.

| | Plate 19 → 22 slide | Plate 21 → 22 knob |
|---|---|---|
| Along the rim | 17.7 → **17.0** | 13.7 → **12.3** |
| Beyond the 5 mm rim | 4.4 → **4.2** | 5.0 → **4.7** |
| Highest point above the rim's face | 7.7 | 8.1 with the grip, **6.1** with the cross slot |

## The ring

One 45 mm round cutter, 8 high, with six housings: slides at 0, 120 and 240 degrees, knobs at 60, 180 and 300 (a small pit in the rim beside the first slide). A stamp disc from plates 5 to 8 has three notches: as it is, it locks with the slides; turned 60 degrees, with the knobs.

## Checked in the CAD **[C]**

- Every part one valid solid; every print file closed ([data](data/coupon22.json)).
- On the ring, at shut and open, no moving part in the ring, the disc or the opening; each bolt bites the disc 15.1 mm³.
- Straight pieces ([slide](data/cartridge4.json), [knob](data/knob3.json)) give the same results as plates 19 and 21: nothing overlaps from shut to open but the clicks; parts go in; covers and knob held when lifted.
- On whole cutters: three slides fit on 82 of 84 outlines, three knobs on 83; on circle 40, heart 50 and goat 75 nothing overlaps ([slide](data/cart4-sets.json), [knob](data/knob3-sets.json)).

**Sliced for the A1** (file set for PLA Tough+): success, **52 minutes, 11 g, no warnings**.
