# Handle V6.1 TwistLock · 13 December 2026

> **Superseded for new sets by [V7 WedgeLock](../V7/STANDARD.md) on 14 December 2026.** Saved V6.1 projects keep and rebuild their V6.1 parts. The handle placement rules below still apply to V7.

V6.1 is the redesign of V6.0 that the owner requested after the [independent V6.0 review](../../../docs/review/v6-twistlock/REVIEW.md), which concluded "redesign required before printing". It keeps the V6.0 mechanism and stamp envelope and changes the handle seat, springs and dimples. **Geometry only. Hold printing until the coupon set in section 9.1 of the review passes and the owner approves a print.** Retain [R23.5](../R23.5/STANDARD.md) for the cutter and other unaffected requirements, and all [P1 release gates](../R23.3-P1/Charm_R23_3_P1_Verified_Profile_Standard.md). Never mix revisions: a V6.1 handle does not fit a V6.0 stamp, and the reverse. Never resize the mechanism to fit artwork.

## Dimensions in mm

- **PLA stamp, back down.** Same recess as V6.0:
  - deboss backing 4.00, recess depth 2.50, continuous web 1.50 minimum; for a 3.00 engraving use 7.00 backing;
  - circular Ø29.60 mouth with a 0.42 straight pilot, then a relieved taper to Ø29.20 at the floor;
  - reverse cone Ø6.60 root to Ø11.00 head, flush with the rear face, 7.00 across the entry flats.
- **Dimples (changed).** Four open R1.00 scallops, 0.20 deep, at 0/90/180/270°. Every convex lip edge is rounded R0.30. V6.0 used R0.80 scallops 0.16 deep with sharp lips.
- **Clear area.** Keep the Ø30.00 envelope plus the 2.00 default edge margin (Ø34.00) inside the backing, centred on the pressing balance point (see Handle placement). The design itself is never moved or scaled.
- **PETG handle, upright on the insertion end.**
  - Base Ø30.00, 5.66 total including 1.96 inserted.
  - The flat 0.20 land seats on the rear plane. The pilot is Ø29.36, 0.12 clearance per side, and the bevel lies inside.
  - Floor clearance 0.54. V6.0 had 0.22, which bridge sag could consume.
  - Grip height 15.00, overall 20.66, through hole Ø4.00.
- **Springs (changed).** Two integral leaves 21.8 long × 1.40 thick × 3.56 tall:
  - leaf ends rounded R0.38 inside and R0.28 outside;
  - channel y 5.10 to 7.92, so a wall stops the leaf after 0.66 of travel; channel corners R0.38 and a 0.36 roof chamfer.
- **Followers.** R0.90 followers with an R0.30 rounded lower edge, contact plane 1.36 below the rear face. The tip sits at r 3.938, preloaded 0.165 against the cone.
- **Use.** Enter diagonally from the back. Turn 45° one way to the horizontal lock, the standard position (see Handle placement). Turn 45° the other way for the optional vertical lock, 90° from horizontal. To remove, unload, turn back to the diagonal and lift. There is no hard rotational stop: turning past a lock climbs the cone lobe toward the other lock, and that resistance is higher than the release resistance.

## Handle placement · 14 December 2026

These two requirements take precedence over every other placement, backing-size and layout consideration. When they conflict with anything else, the other feature changes: the backing grows, a fixed backing size is refused, or the design must be edited. The handle is never moved or turned to make room.

1. **Even force: centre on the pressing balance point.** The handle axis and the recess and boss sit exactly on the area centroid of the stamp face that touches the dough, in stamp (mirrored) coordinates. Pressing through the handle then loads the whole face evenly. For a deboss stamp the face is the raised artwork. For an emboss stamp it is the flat face around the engravings, which is the backing minus the artwork.
   - **Automatic backing.** Add a round Ø34.00 pad (with a 0.50 rounded edge) centred on the balance point. For embossing, the face grows with the pad, so repeat until the mount fits at the balance point of the grown face.
   - **Fitted backing shape (Fit the design).** Enlarge the shape until the Ø34.00 clear area fits at the balance point.
   - **Fixed backing size.** If the clear area does not fit at the balance point, refuse the stamp and say so. Do not search for another position.
   - Do not hand-place V6.1 handles. A saved manual position is ignored. The search that R23.5 and V6.0 use (first fit outward from a blended centre) does not apply to V6.1.
2. **The standard lock is horizontal.** The mount is never rotated: the boss flats and dimples are fixed so that, in the horizontal lock, the 14.7 × 4.4 grip's long axis follows the artwork's horizontal (X) axis. Keep the vertical lock as an option: the user may turn the handle the other way to lock the grip along the artwork's vertical (Y) axis. Do not remove the vertical dimples.

Saved R23.3-P1, R23.5 and V6.0 projects keep their released placement.

## Print rules that the geometry depends on

- **Handle: A1 PETG, 0.20 first layer, then 0.16 layers, 100 % infill, no supports.** The seat face (the land underside) is designed on layer boundary 11 (0.20 + 11 × 0.16 = 1.96). On another layer height the slicer moves the seat. That changes the floor clearance and moves the follower contact on the cone, about 0.05 interference for every 0.06 of seat shift. Re-derive the insert before using any other handle layer height.
- **Stamp: R23.5 schedule with thin bridges and elephant's-foot compensation on.** The fit window below assumes the +0.086 radial staircase bias from this stamp schedule and the 0.16 handle schedule.

## Design estimates, not test results

These come from the slice contact model in the [V6.1 design note](../../../docs/research/v6/CLICK61.md). That model was checked against the exact CAD interference sweep, which agreed within 0.021.

| Combined radial print error *e* | Clamp | Release torque (geometric + μ 0.2 friction) | Crest bending strain |
|---|---|---|---|
| −0.04 (loose end of the window) | 4.1 N | 64 N·mm | 1.11 % |
| +0.086 (nominal print, standard profiles) | 8.5 N | 98 N·mm | 1.56 % |
| +0.21 (tight end of the window) | 12.8 N | 135 N·mm | 2.00 % |

The working window is about −0.04 to +0.21, 0.25 wide. V6.0's was 0.20, and a nominal V6.0 print landed outside it. Physical holding force, release torque, wear, creep and flush seating are **not verified**.

## Review before printing

- Check the [V6.1 CAD audit](../../../docs/research/v6/click61-audit.json) and [verification figure](../../../docs/research/v6/click61-verification.png).
- Re-slice both parts in Bambu Studio with the real A1 and X2D profiles. The support-free result so far comes from a PrusaSlicer stand-in.
- Run the review's coupon plan: four receivers, two handle bases, about 25 g. This is the release gate.
- The exact OCCT parts come from [compile_click61.py](../../../packages/kernel/research/v6/compile_click61.py), with parameters in [v6.1-click.json](../../../packages/defaults/research/v6.1-click.json) layered over the V6.0 stack. Run [click61_check.py](../../../packages/kernel/research/v6/click61_check.py) after every change.
- Preserve the immutable V6.0 and V6.1 parts for saved projects when introducing future revisions.
