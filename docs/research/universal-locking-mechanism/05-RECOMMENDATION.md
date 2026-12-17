# Recommended design

Deliverables 7 and 8. Marks: **[C]** calculated, **[E]** estimated, **[A]** assumed, **[S]** published.

> **Latest:** plate 5 was printed and neither bolt passed. The [captive thumb bolt](12-CAPTIVE_BOLT.md) was printed next, on plate 6, and improved on plate 7, which was still loose and barely caught when shut. The [snap-in bolt](13-SNAP_BOLT.md), plate 8, binds when opened and is dropped. The [lock module](14-LOCK_MODULE.md), plate 9, was turned down before printing. [Four different locks](15-FOUR_LOCKS.md) were drawn for plate 10; the owner found most of them too big. A [rocker hidden under the rim](16-ROCKER.md), plate 11, was too long for small cutters. The [turn button](17-TURN_BUTTON.md), plate 12, was turned down for its looks. The [sideways slide](18-SIDEWAYS_SLIDE.md), plate 13, was tried and binds both ways. Its [redrawn version](20-STRONGER_SLIDE.md), plate 15, has a new drive and a solid bolt and is to be printed next; [two backups](19-BACKUPS.md) are ready in case it fails.
>
> **Update, same day:** the owner likes the bolt's clean look, and it was redrawn twice, last as the [thumb bolt](10-THUMB_BOLT.md). Print test plate 5 (thumb bolt and its [hidden sister](11-HIDDEN_BOLT.md)) first. This page is the lever, which stays ready as the alternative.

## Recommendation

1. **Keep the turning lever** and its places, as the owner prefers.
2. **Put the pivot on the lever:** a post with two wings in a shaped hole. Drop the split pin and the C clip.
3. **Replace the receiver with the new jaw,** glued into a seat 0.40 deep. Drop the rail and the groove.
4. **Keep it optional and off by default.**
5. **Keep the bolt on paper** as second choice.

None of this is a change yet. The owner decides after the test plate.

## Why

| Reason | Evidence |
|---|---|
| Never in the way of the stamp | Nothing in the opening with the levers parked, three whole cutters **[C]** |
| Removes the worst part | The clip needed 4.3 to 9 % strain; nothing here goes over 0.6 % nominal **[E]** |
| Fewer parts | 10 to 4; two of them glued on |
| Strong where it was weak | Post Ø5 instead of a Ø3 neck: 14 against 65 N/mm² for the same push **[E]** |
| The stamp's back stays whole | 3.60 left instead of 1.95 **[C]** |
| Prints on the owner's machines | 0.4 nozzle, no supports, sliced without warnings |
| Cheap to build into the program | Same places, same ears, same parking hole |

### What speaks against it

- **In the matrix it is not first** ([03](03-MATRIX.md)). The bolt fits more shapes.
- **The post stands across the layers.** A hard knock on an open lever could snap it.
- **It depends on glue.** The handle does too.
- **Its place still depends on the handle,** so stamps that share a cutter stay refused.
- **The click's strength varies about eightfold** over the print error assumed. A roof that is longer and softer would vary less, but the jaw would grow.

## How much error it forgives

| Surface | Room | If the print is 0.2 off in all |
|---|---:|---|
| Post in hole | 0.20 a side | Touches, may be stiff. Three sizes are tested |
| Wings in the shaped hole | 0.15 outward, 3 degrees | Needs a push to drop in |
| Wings under the ear | 0.20 | Rattles up to 0.4, or turns stiffly |
| Roof over the lever | 0.13 at rest | Roof presses lightly on the lever |
| Ridge against the bump | 0.25 overlap | 0.05 to 0.45: push 0.6 to 5.2 N **[E]** |
| Jaw in its seat | 0.15 | Sand the jaw |

## Dimensions and tolerances

All numbers are in [data/params.json](data/params.json) (`key` and `jaw`), which the CAD reads. Everything not listed stays as in R23.5.

### Lever and pivot

| Size | mm | Tolerance | Critical |
|---|---:|---:|---|
| Post | Ø5.00 | ±0.10 | **yes** |
| Hole in the ear | Ø5.40 | ±0.10 | **yes** |
| Wings: radius, rim | 3.50, 0.80 high | ±0.15 | no |
| Wings: width | 70° and 40° | ±2° | no |
| Openings for the wings: radius, width | 3.65, wing + 3° each side | ±0.15 | no |
| Wide opening points | to the cutter's wall | — | yes |
| In and out at | 225° | ±3° | yes |
| Room under the ear | 0.20 | +0.15 / −0.10 | **yes** |
| Shoulder of the wings | 45° | — | yes, for printing |
| Foot of the lever | Ø7.20 | ±0.2 | no |
| Ear, parking hole, arm, bump | as R23.5 | | |

### Jaw and seat

| Size | mm | Tolerance | Critical |
|---|---:|---:|---|
| Length along the lever | 6.50 | ±0.2 | no |
| Overlap of ridge and lever | 0.25 | ±0.10 | **yes** |
| Roof | 1.25 | ±0.08 | **yes**: force goes with its cube |
| Back wall | 1.60 | ±0.1 | no |
| Ridge | 2.15 from the lever's middle, flat 0.50, sides 45° | ±0.15 | no |
| Gap above, below the lever | 0.13, 0.25 | ±0.10 | yes |
| Seat depth | 0.40 | ±0.10 | **yes**: sets the height |
| Seat gap round the jaw | 0.15 | +0.1 / −0.05 | no |
| Back of the stamp left under the seat | at least 1.50 | — | yes |

### By material and printer

| Choice | Start with | Status |
|---|---|---|
| PLA Tough+, A1 0.4 | overlap 0.25, hole 5.40 | to be set by the test plate |
| PLA Tough+, X2D 0.4 | the same | to be checked after the A1 |
| PLA Basic | not for jaw or lever | **[A]**, more brittle |
| PETG | overlap 0.25 | **[A]**, only if Tough+ cracks |

Only two numbers are meant to change after tests: the overlap and the hole.
