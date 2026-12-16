# The finalists

Deliverable 6. Marks: **[C]** calculated, **[E]** estimated, **[A]** assumed, **[S]** published. Nothing is printed. The CAD is rigid and at nominal size. Lengths are in mm. "Pressing face" is the flat side of the cutter your hand pushes on; it lies on the print bed.

The brief asks for three. Two pass the owner's gate and were worked out: the **lever** and the **bolt**. The third, the **click**, was worked out before the gate was set and is kept here as rejected.

## A. Lever with its own pivot, and a new jaw (ready as the alternative)

### The pivot: no pin, no C clip

![Dropping in, trapped, and from the blade side](figures/pivot-3d.png)

A post Ø5.00 is part of the lever. At its end are two wings, one 70 degrees wide and one 40. The hole in the ear has the same shape. Wings and hole line up at **one position only: 225 degrees**, that is pointing away from the cutter and backwards. Working positions are 0 (shut) to 90 (parked), so the lever would have to be turned 135 degrees past its parking place before it can come out. Turned in, the wings sit under the ear and hold it.

- The wings have a 45 degree shoulder, so the lever prints upside down, flat top on the bed, without supports.
- All assembly is from the hand's side. Nothing has to be pushed on from below.
- It replaces two pin halves and one clip for each lock, and the clip was the part that had to stretch to about its breaking point.

### The jaw

![Jaw and seat, lever on its way in, shut](figures/jaw-3d.png)
![Section: shut, and passing the throat](figures/jaw-section.png)

One C-shaped profile, 6.5 long. A small ridge on its floor and the springy roof above make a throat that is 0.25 lower than the lever. Turning the lever in lifts the roof by 0.25; then the lever's bump drops behind the ridge and everything is relaxed. A stop behind the lever ends the movement. The jaw is glued into a seat 0.40 deep, which also puts it in the right place.

**Use**

1. Once: glue the two jaws in, drop the two levers in, turn them to their parking place.
2. Cut. Put the stamp through the cutter; with the levers parked nothing is in its way.
3. To store: stamp in the cutter, back 1.95 below the rim; turn both levers in until they click.

| Property | Value |
|---|---|
| Material | PLA Tough+, for lever, jaw and cutter |
| Holding | By shape, both ways: the jaw surrounds the lever, the wings and the foot hold the lever in the ear |
| Push at the lever's end to click | 2.9 N; 0.6 to 5.2 N for a print 0.2 loose or tight **[E]** |
| Strain in the roof | 0.58 %; up to 1.04 % on a tight print **[E]**. Estimated limit for frequent use 0.79 %, for single use 1.31 % **[E]** |
| Load on the post, 10 N at the lever's end | 14 N/mm² **[E]**, against 21 N/mm² strength upright **[S]**. The old pin's Ø3 neck: 65 **[E]** |
| Plastic | Lever 0.56 g, jaw 0.33 g: 1.8 g a set **[C]** |
| Print position | Lever upside down; jaw standing on its end; cutter and stamp as now. No supports, 0.4 nozzle |
| Reach toward the dough | 5.00 (5.25 now) **[C]** |
| Above the pressing face | Lever 3.55, jaw 4.93 (6.08 now) **[C]** |
| Stamp's back left | 3.60 of 4.00, 73 % of the bending stiffness there; was 1.95 and 12 % **[C]** |

| Failure | Cause | Effect | What is done about it |
|---|---|---|---|
| Lever snaps at the post | Dropped, or bent hard; layers lie across the post | That lock is gone | Ø5 instead of Ø3; print another, 0.6 g |
| Click too weak or too stiff | Print error in the ridge | Lever swings, or is hard to turn | Three strengths on the test plate |
| Jaw comes off | Poor glue | Stamp not held there | 65 mm² of glue face; the seat takes the sideways push |
| Ridge wears round | Use | Click fades; the lever still holds until it swings out | 200 turns on the test sheet |
| Lever tight in its hole | Squeezed first layer | Will not turn | 0.20 of room; three hole sizes on the test plate |
| Lever falls out | Turned to 225 by hand | Small loose part | Cannot happen between shut and parked |
| Flour in the hole | Use | Stiff lever | Lift it out and rinse |

**For:** the owner's choice; holds by shape; opening free; cleans without tools; smallest change to the program. **Against:** levers stay above the rim; small shapes do not have room; two glued and two loose small parts.

## B. Flat bolt in the rim (replaced by the thumb bolt)

> Replaced by the [thumb bolt](10-THUMB_BOLT.md), which is the one to try first: thumb button on the hand's side, nose 3 mm long. What follows is kept as a record.

![Going in, open, and shut seen from the hand's side](figures/bar-3d.png)

The push-in bolt, redrawn after the owner's remarks so that a hand is much less likely to shut it by accident, and it hardly sticks out. Everything about it is in [09-FLAT_BOLT.md](09-FLAT_BOLT.md).

**For:** smooth rim, opening free, fits all 84 outlines, stamps can share a cutter, no glue. **Against:** three small things to slide, a firm push opens it, more work in the program, a 5 mm rim.

The first version had its springs pointing outward and stood up to 8.4 past the rim when open ([sections](figures/slide-sections.png), `cad/parts.py`). It is replaced.

## C. Click spring in the lip (rejected)

![Section through the bump](figures/click-section.png)

Three spring fingers in the lip with bumps that snap into the stamp's edge, and the same as a replaceable insert. It printed most simply and had no loose parts. **Rejected by the owner on 16 December 2026: the bumps always stand 0.55 in the stamp's path, so the lock is in the way whenever the stamp goes through the cutter.** The CAD stays in `cad/parts.py` as a record. The test plate made for it is withdrawn.

## What the CAD check covered

Results: [data/jaw.json](data/jaw.json), [data/lever-sets.json](data/lever-sets.json), [data/bolts.json](data/bolts.json), [data/audit.json](data/audit.json).

| Check | Lever | Bolt |
|---|---|---|
| Every part a valid single solid | yes | yes |
| **Anything in the opening with the lock open** | **0 mm³** on circle 75, goat 75 and heart 50 | **0 mm³** on circle 75, goat 75 and circle 40 |
| Stamp moved through the whole cutter | 0 overlap, 26 places, jaws on the stamp, levers parked | 0 overlap, 45 places |
| Shut, all parts against each other | 0 | 0 |
| Lock's own movement | Lever turned right round: only its bump touches, as meant | 8 places, only the click ridge touches, as meant |
| Coming out | At 225 degrees only, tried every 5 degrees; free on the way up | — |

The lever's bump reaches 0.35 below the pressing face, so it rides over the rim by tipping the lever about 2 degrees, as it does today. The room at the pivot allows that **[C]**. On the goat the bump also crosses the rim at 225 degrees, and is free after 0.36 of lift. The check bends nothing by physics, and the handle was not in it.

## What would change in Charm Studio

| | Lever | Bolt |
|---|---|---|
| Stamp | shallow seats instead of grooves | edge notches instead of grooves |
| Cutter | the round pivot hole becomes a shaped one | new housings, and a 5 mm rim |
| Loose parts page | new lever and jaw; pin and clip go | bolts |
| Placement | **none** | new search |
