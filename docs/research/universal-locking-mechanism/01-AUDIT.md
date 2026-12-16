# The present lock: audit and root causes

Deliverables 2 and 3. Subject: DuoLock, R23.5 section 3, as built in `packages/defaults/research/duolock.json`, `packages/kernel/research/duolock/lock.py`, `packages/contours/src/locks.ts` and `packages/kernel/src/occt/duolock.ts`. Marks: **[C]** calculated, **[E]** estimated, **[A]** assumed, **[S]** published. Nothing has been printed.

## How it works

![Parts of the present lock](figures/current-3d.png)

A lever turns on a pin at the cutter's ear. Its free end slides into a C-shaped receiver on the back of the stamp. Two locks per set, ten loose parts: 2 levers, 2 receivers, 4 pin halves, 2 clips. The receiver sits in a groove in the stamp's back. Turned 90 degrees, the lever parks over a second hole in the ear.

![Section through the present lock](figures/current-section.png)

## What load it really carries

| Situation | Load on the lock |
|---|---|
| Stored, carried, turned over | Weight of stamp and handle: about 24 g, 0.24 N **[C]** for a 70 mm round stamp |
| Shaken or dropped | Some multiple of that. At 10 g about 2.4 N **[E]** |
| Cutting | None: the hand pushes on the cutter |
| Stamping | None: the lock must be open, so that the stamp can go down |
| Lock fails | The stamp falls out. No danger to the user, apart from loose small parts |

The lock is far stronger than this asks for, and pays for it in parts and tight gaps.

## Findings

| # | Finding | Evidence |
|---:|---|---|
| 1 | All 8 running gaps (0.05 to 0.13 mm) are smaller than normal print variation, taken as 0.10 mm per surface **[A]**. The chance that all eight stay free is about 20 % **[C]** | `data/estimates.json` |
| 2 | The clip (inside Ø3.20) must pass a Ø4.85 shoulder. That needs about 9 % strain **[E]**; the material breaks at 9.4 ± 2.3 % **[S]**. Pushed on from the side it needs about 4.3 % **[E]**, still far above what is wise | standing open hold in the [DuoLock notes](../duolock/README.md) |
| 3 | The groove is 2.05 mm deep in a 4.00 mm back. 1.95 mm is left, with about 12 % of the bending stiffness at that spot **[C]** | R23.5 section 3 |
| 4 | The groove sets a thickest-part rule: the back must be at least 3.55 mm, plus the depth of an engraving **[C]** | `minLockBackingMm` |
| 5 | The groove's roof is a 3.80 mm bridge **[C]**. Sag there goes straight into a fit with 0.075 mm of room | CAD |
| 6 | The lever must bend about 1.3 % **[E]** each time it rides over the lip: at the limit for a single use, over the limit for frequent use | `data/estimates.json` |
| 7 | The ears stick out about 5.7 mm past the lip **[C]** and the levers sweep over the back, where the fingers are | CAD |
| 8 | It does not fit every set: 73 of 84 outlines **[C]**. Most failures are small shapes, where the lever would hit the handle | `data/placement.json` |
| 9 | The small parts need the 0.2 mm nozzle and 0.08 mm layers on the X2D | R23.5 section 4 |
| 10 | Levers, pins and clips are small enough to swallow. They would fit in the US test cylinder for toys (31.7 mm wide) **[C]**. A cutter is not a toy, but these sets are made for baby parties | [16 CFR 1501.4](https://www.law.cornell.edu/cfr/text/16/1501.4) |
| 11 | Lock places move with the artwork (next section) | `data/shared-cutter.json` |
| 12 | One hand only: a mirrored set cannot close. Now refused | independent review |
| 13 | The closed pin reaches 5.25 mm from the pressing face toward the blade, so a low cutter would press it into the dough. Under 11.25 mm is now refused (5.25 + 6 mm of dough **[A]**) | independent review |
| 14 | Lip flanges of 3.0 mm or more are always refused | independent review |
| 15 | V6.1 stamps kept only 15 mm clear for a 30 mm handle, so a groove could break into the handle's recess. Fixed | independent review |

### One cutter, several stamps

`stampLocks` in `packages/kernel/src/occt/stampNodes.ts` gives `placeLocks` the handle's place, and the handle sits on the balance point of the *artwork*. Stamps with the same outline but different names can share one cutter. Checked with the program's own `balancePoint` and `placeLocks` on an 80 × 56 oval:

| Design | Handle at (mm) | The two locks moved by |
|---|---|---|
| One even line | 0, 0 | — |
| A longer line below | −1.3, −4.5 | 6.9 and 2.9 mm **[C]** |
| A heart on the left | −7.1, 0 | 2.9 and 1.0 mm **[C]** |

The pin has about 0.1 mm of room in its hole. A second stamp with such a difference will not lock. The designs are made up for the check; real names will differ. Commit 29b5a8f, made while this study was running, makes the program refuse such a set with a plain message. That avoids a bad print; the limit itself stays, and only a place that does not depend on the handle removes it.

### The standard disagrees with itself

R23.5 section 3 removes the swept channel from the cutter's lip, but also asks for 0.20 mm of cam interference in the receiver, which exists only if the receiver keeps the same kind of channel. The CAD keeps it in the receiver (note 1 of the [DuoLock notes](../duolock/README.md)). The text should say so.

### The independent review

A separate review of the lock's CAD ran beside this study. Findings 12 to 15 are its work, reported by the lead session and not repeated here; the fixes are in commit 29b5a8f, not in this branch. Nothing was printed there either.

- **It confirms finding 11 on another shape.** On a 60 mm circle, two pictures put an ear at (38.23, 9.54) and at (38.74, −7.15), and a shared cutter was off by 8.95 to 28 mm. The oval above gave up to 6.9 mm. The size depends on the designs; the cause is the same.
- **What it found right.** With a stamp and its own cutter, every lock lines up: 14.35 mm from pivot to groove end, 0 off axis. Nothing overlaps at 0 and 90 degrees. Of 960 cases (library shapes, 36 to 90 mm, four handle sizes) 831 were built and 129 refused with a reason. At least 3.66 mm stays between groove and V7.1 recess.
- **What it did not check:** the 1.50 mm wall at the groove's sides and end, a full lever sweep against the handle, and any physical fit.

So the drawing of a single set is sound. The weakness is in the concept, the printing and the limits it puts on the rest.

## History

| Revision | Lock |
|---|---|
| R22.6 | 3.8 mm pivot, PETG, rail with detent and pocket |
| R22.9, R23.1 | finer parts on a precision plate |
| R23.3 | 4 mm ears, cam tracks in the rim, Ø4.10 ring on a Ø4.00 neck |
| R23.5 (now) | flat lip, holes right through, neck Ø3.00, clip Ø3.20 |

No revision has a recorded print or fit result. Each change moved a tight gap to another place.

## Root causes

1. **Wrong load case.** It is built like a lock that resists a pull. The job is to hold 25 g. Everything else follows from this.
2. **Too many fits in a row.** Cutter, pin, lever, receiver and stamp form a chain of eight gaps. Widening them does not help: the lever then rattles and its bump no longer catches. Fewer joints is the only cure.
3. **The receiver is held by a rail.** So there must be a deep groove, so the back gets weak and the roof must bridge. **Glued on, as the handle already is, it needs only a shallow seat.**
4. **Stiff parts where a spring is needed.** A printed part varies by tenths. A stiff clip or lever turns a tenth into a jam or a rattle. A soft spring turns it into a slightly different push.
5. **The place depends on the handle,** because the levers turn over the stamp's back. The handle follows the picture, so the lock belongs to one picture and not to one outline. The new lever lock does not cure this; a lock whose place comes from the outline alone would.
6. **The lock reaches into its surroundings:** down toward the dough, over the back, out past the lip, and one way round only. Each reach became a rule that refuses some sets.

## The brief's questions

| Question | Answer |
|---|---|
| Is a rotating latch needed? | No, but with a better pivot and jaw it is a sound choice, and it is the owner's |
| Are two points needed? | Yes: two on opposite sides |
| Fewer parts? | Yes: four instead of ten, two of them glued on |
| Can the recesses go? | Nearly. A seat 0.40 deep replaces a groove 2.05 deep |
| All on the cutter? | All but the jaw |
| One springy part instead of several? | Yes |
| Use the lip or the backing as the catch? | Only with the bolt. A spring in the lip would stand in the stamp's way |
| Do parts stay attached when open? | Yes |
| Does it forgive print error? | Better than now: 0.20 of room at the pivot, and ±0.2 mm in the jaw changes the push, not whether it holds. [05](05-RECOMMENDATION.md#how-much-error-it-forgives) |
| Is a removable outside clip better? | No. It gets lost and is in the way. But it is the simplest thing to add to an old set |
| One standard interface? | Yes: the hole in the ear and the seat in the stamp |
| Does it adapt to odd outlines? | 73 of 84 tried **[C]**, as now |
