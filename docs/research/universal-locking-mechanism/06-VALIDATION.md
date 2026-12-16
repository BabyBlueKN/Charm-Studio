# Prototype and validation plan

Deliverable 9. The rule: the smallest print that can say no comes first. No full set before step 3. Each step starts only when the one before has passed and the owner agrees.

| Step | Print | Question | Size |
|---|---|---|---|
| **1** | Three rings and a disc | Does the click work, and how strong? | 52 min, 19.5 g (sliced) |
| 2 | Only what step 1 leaves open, see below | Other material, other printer, other shape | about 1 hour each **[E]** |
| 3 | One 40 mm and one 75 mm set, without fine artwork | Real cutters in dough | about 3 to 5 hours **[E]** |
| 4 | The 75 mm PRECIOUS BOY set | Regression against a set the owner knows | a normal set |

**For step 4** the set is not in the repository's `fixtures/`; only older files are in the R23.3 reference kit. The owner's current design file is needed then, not now.

## What the first coupon covers

![Ring and disc](figures/coupon1.png)

The ring is the true cutter section cut off at 8 mm, and the disc is a stamp's backing. 40 mm round is the tightest common curve, so the modules stand at their 12 degree lean. The rings differ in one number, the nub's reach: 0.75, 0.90 and 1.00 mm. All four parts are valid, closed, and free of collisions through the movement **[C]** ([data/coupon.json](data/coupon.json)).

The slicer keeps the spring free. These are the real toolpaths of one spring in ring 2, at four heights: slots open from the first layer, the arm laid as lines along its length, and the window's roof bridged (right).

![Toolpaths](figures/coupon1-toolpath.png)

## All tests

| Test | How | Pass | Step |
|---|---|---|---:|
| Clearance variations | Rings 1, 2, 3 | At least one ring passes everything below | 1 |
| Retention | Scale, push at the middle | 200 to 900 g, and all three nubs click | 1 |
| Accidental opening | Shake 10 times, then drop the joined pair from 30 cm on a towel, 5 times | Stays in | 1 |
| Off-axis load | Push 5 mm from the edge | Lets go, no jam | 1 |
| Mounting strength | Thumb on each spring, 5 times | No break | 1 |
| Repeated use | 200 clicks, then 1,000 on one ring in step 2 | At least 70 % of the first force, no cracks | 1, 2 |
| Creep | One week clicked in, at room temperature | At least 70 % of the first force | 1 |
| Material | Best ring in PETG | Better wear than PLA Tough+, or drop it | 2 |
| Printer | Best ring on the X2D, 0.4 mm | Force within 30 % of the A1 | 2 |
| Orientation | Ring lies flat only. Printing it upright would put the layers across the arm (60 % of the strength **[S]**), and the cutter never prints that way | Not printed; reason recorded | — |
| Curves | A 60 mm piece of the goat's outline with inward places | As ring 2 | 2 |
| Pin and socket | Not needed for Click: it has none. Rail and key coupon only if the insert is developed | Slides in by hand, no rattle | — |
| Washing | Warm water, soap, soft brush; flour in the slots first | Spring moves freely, slots clean | 2 |
| Real use | 30 cookies | No dough in the slots, the hand does not notice the springs | 3 |

**200 clicks** stand for about 100 cookies **[A]**, or a few parties. The 1,000 is for a set used every week for a year **[A]**.

## What each result means

| Result of step 1 | Next |
|---|---|
| One ring passes | Reach set from that ring; step 2 |
| All too weak | Reach or arm thickness up, print one ring again |
| All too hard, or white lines at the root | Arm 13 to 14 mm long or 1.1 thick; one more ring |
| Springs break before 200 | Click insert, with a rail coupon |
| Holds at first, then wears loose | Slide, with longer side arms. Or no lock |
| Springs stuck to the rim | Relief 0.15 to 0.25, print again |

## File rules

The print file follows the repository's 3MF rules: the printer's own full profile, native filament, sliced here with the installed Bambu Studio without warnings ([data/coupon-slice.json](data/coupon-slice.json)). It goes to the git-ignored folder `tools/validate/out/lock-coupon`. A slice is not a print: fit and strength stay open until the owner reports.
