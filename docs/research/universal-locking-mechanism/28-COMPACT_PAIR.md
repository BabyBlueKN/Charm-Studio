# Plate 23: the slide and the knob made compact, on one ring

18 December 2026. The owner: make plate 19 (slide) and plate 21 (knob) as compact as possible without losing function, put both on one round cutter with half the housings each, and add a knob with a recessed cross slot. That was plate 22. On the owner's request Codex reviewed it (LK-02) and found real faults, so plate 22 was stopped on the printer before its first layer and revised into plate 23.

Marks: **[C]** calculated, **[E]** estimated. Lengths in mm. Not printed.

![The ring](figures/coupon23.png)
![The knob, both heads](figures/knob3.png)

## What Codex found in plate 22, and what changed

| Codex found (LK-02) | Plate 23 |
|---|---|
| **Both knobs printed standing on their pin**, the hub's underside unsupported 1.35 above the bed | Knobs print **upside down**: the cross-slot knob on its flat top, the grip knob on its grip, which is now a ridge with 45 degree sides (with a brim). Checked on the print files: no flat underside left above the bed except two small bridges in the cross knob (the slot's floor, 1.1 wide, and the edge mark) |
| **Knob instructions wrong**: with the bolt half way, the pin misses its groove by 1.55 | Bolt pushed fully out (shut) before the shut knob goes in; checked: knob and cover go in over the shut bolt without touching |
| **Travel short of 3** once the play in the drive is taken up (about 2.9); the open knob's nose could stay 0.02 in the stamp's path | Travel 3.1 → **3.3** on both; the open nose now stands 0.3 clear of the stamp's path [C], about 0.06 to 0.1 after play |
| **Knob cover's end walls** could touch the springs when snapping in | Room behind them 0.45 → 0.6 |
| Cover tops **0.3 over the springs** could sag onto them | 0.4 |
| Slide fits under 0.10 | Button sides and rib groove 0.08 → 0.10; under the ledges 0.06 → 0.08 (the owner asked for a close fit there) |
| Knob 0.05 above the floor | 0.10 |
| Cross slot left 0.35 of floor | Slot 2.0 → 1.6 deep: about 0.7 of floor |
| The knob's stamp check tested the notch instead of the stamp | Fixed: the bolt clears the stamp at home and catches it lifted either way |
| Grip corners 0.03 from the cover's hole | The ridge grip lies inside the neck's circle: 0.1 |

Codex found sound: the slide's direction, rib and clicks; the knob's drive and its self-locking at shut and open; the dimples lined up with the springs; every spring bending along the layers, none joined at its base; the ring and disc indexing.

## The two locks

**Slide (cart4.py):** plate 19's slide with thinner cover end walls (0.75, the snap springs), 1.0 cutter end walls, 1.2 behind the bolt, travel 3.3 (button travel 5.5). **Knob (knob3.py):** plate 21's knob with the same thinner walls, travel 3.3; a firm click, about 37 N mm to turn out of it [E]. **Cross-slot knob:** the same knob, its top 0.2 below the cover, with a cross slot 1.1 wide, 4.0 long, 1.6 deep and a cone for a Phillips tip; it fits the same housing.

| | Slide | Knob |
|---|---|---|
| Along the rim | 17.4 (plate 19: 17.7) | 12.6 (plate 21: 13.7) |
| Beyond the 5 mm rim | 4.4 | 4.8 |
| Highest point above the rim's face | 7.7 | 8.1 with the grip, 6.1 with the cross slot |

## The ring

One 45 mm round cutter, 8 high, six housings: slides at 0, 120 and 240 degrees, knobs at 60, 180 and 300 (a small pit in the rim beside the first slide). A stamp disc from plates 5 to 8 has three notches: as it is, it locks with the slides; turned 60 degrees, with the knobs.

## Checked in the CAD **[C]**

- Every part one valid solid; every print file closed ([data](data/coupon23.json)).
- On the ring, at shut and open, no moving part in the ring, the disc or the opening; each bolt bites the disc 15.1 mm³.
- Straight pieces ([slide](data/cartridge4.json), [knob](data/knob3.json)): nothing overlaps from shut to open but the clicks; every part goes in in the stated order; covers and knobs held when lifted; both knob heads.
- Whole cutters: three slides fit on 82 of 84 outlines, three knobs on 83; on circle 40, heart 50 and goat 75 nothing overlaps ([slide](data/cart4-sets.json), [knob](data/knob3-sets.json)).

**Estimated [E]**, preliminary (Codex: simple beam and ramp models): slide click about 2.6 N, cover press-in about 6 N; knob click about 37 N mm, cover press-in about 2 N; barbs shear at about 70 N; knob pin gives at about 39 N.

**Sliced for the A1** (file set for PLA Tough+): success, **53 minutes, 11.3 g, no warnings**.
