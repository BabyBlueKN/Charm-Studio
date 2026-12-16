# Prototype and validation plan

Deliverable 9. The rule: the smallest print that can say no comes first. No full set before step 3. Each step starts only when the one before has passed and the owner agrees.

| Step | Print | Question | Size |
|---|---|---|---|
| **1** | Cutter edge, stamp edge, levers, jaws | Does it drop in, turn, click and last? | 46 min, 11 g (sliced) |
| 2 | Only what step 1 leaves open | Other strength, other printer | under 1 hour each **[E]** |
| 3 | One 75 mm set, without fine artwork | Real use in dough | about 3 hours **[E]** |
| 4 | The 75 mm PRECIOUS BOY set | Regression against a set the owner knows | a normal set |

## What the first plate covers

![Put together, and as printed](figures/coupon1.png)

A true piece of cutter edge with its lip, ears and parking holes, 6 mm high, printed the way a cutter is. The stamp's edge drops in between two end blocks, so both sit at their real heights. The three locks differ in two numbers:

| Lock | Dots on the stamp edge, cuts in the jaw | Ridge overlap | Pivot hole |
|---|---:|---:|---:|
| 1 | 1 | 0.15 (soft) | Ø5.30 (tight) |
| 2 | 2 | 0.25 (normal) | Ø5.40 (normal) |
| 3 | 3 | 0.35 (firm) | Ø5.50 (loose) |

All levers are the same, and any jaw fits any seat, so click and pivot are judged apart. One spare lever and one spare jaw 2 are on the plate. All parts are valid, closed and free of collisions, shut and parked **[C]** ([data/coupon.json](data/coupon.json)).

Real toolpaths from the slicer: the shaped hole, the solid post, the two wings, and the jaw, whose roof (right side) is laid in lines along its length.

![Toolpaths](figures/coupon1-toolpath.png)

## All tests

| Test | How | Pass | Step |
|---|---|---|---:|
| Pivot fit | Drop in, turn, lift out, three holes | At least one is free without wobbling much | 1 |
| Stays in | Shake upside down, levers between shut and parked | No lever falls out | 1 |
| Opening free | Stamp edge up and down, levers parked | Nothing touches | 1 |
| Click | Turn in and out, three jaws | Clear click, one finger is enough | 1 |
| Accidental opening | Shake, then drop from 30 cm on a towel, 5 times | Stays shut | 1 |
| Post strength | Kitchen scale: pull the lever's end up with 1 kg | Not broken | 1 |
| Repeated use | 200 turns | Still clicks, no white lines | 1 |
| Glue | Pull the stamp edge against shut levers, 2 kg | Jaw stays on | 1 |
| Printer | Best pair on the X2D, 0.4 mm | Feels the same | 2 |
| Washing | Warm water, soap; flour in the hole first | Turns freely | 2 |
| Real use | 30 cookies | Levers not in the way of the hand; no dough in the hole | 3 |

## What each result means

| Result of step 1 | Next |
|---|---|
| One jaw and one hole pass | Those two numbers are set; step 3 |
| All clicks too weak, or too stiff | Overlap ±0.10, print jaws only (a few minutes) |
| Lever breaks at the post | Post Ø5.5 and a rounded foot; print levers and the edge again |
| Wings do not fit through | Wing openings +0.1, print the edge again |
| Jaw comes off | Deeper seat (0.8) or roughened faces |
| Levers annoy the hand | Look at the bolt |

## File rules

The print file follows the repository's 3MF rules: the printer's own full profile, native filament, sliced here with the installed Bambu Studio without warnings ([data/coupon-slice.json](data/coupon-slice.json)). It goes to the git-ignored folder `tools/validate/out/lock-coupon`. A slice is not a print: fit and strength stay open until the owner reports.
