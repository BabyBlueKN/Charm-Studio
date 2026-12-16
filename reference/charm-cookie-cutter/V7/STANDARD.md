# Handle V7 WedgeLock · 14 December 2026

**New sets use [V7.1](../V7.1/STANDARD.md): a recess 0.10 mm tighter, glued in. This page stays the base for everything V7.1 does not change, and for saved V7 projects.**

V7 replaces the V6.1 TwistLock for new matched sets, at the owner's request for a smaller, simpler handle that prints quickly, tolerates print variation and is usually installed once. It is a quarter-turn wedge lock: the handle drops into a shallow round recess on the diagonal and turns 45° against a stop, and it tightens progressively as it turns. There are no springs, relief channels, boss or internal cavities. **Geometry only. Hold printing until the coupon check in "Review before printing" passes and the owner approves a print.** Retain [R23.5](../R23.5/STANDARD.md) for the cutter and other unaffected requirements, and all [P1 release gates](../R23.3-P1/Charm_R23_3_P1_Verified_Profile_Standard.md). V7, V6.1 and V6.0 parts do not interchange. Never resize the mechanism to fit artwork.

![V7 WedgeLock sheet](../../../docs/research/v7/wedge-sheet.png)

## Owner requirements (14 December 2026)

- The recess is **Ø15.00 at most** and **2.50 deep at most**.
- The handle base sits **flush with the stamp backing at its edge** and tapers up into the grip. Some rigidity may be traded for this.
- No spring relief channels. Simple, fast to print, tolerant of print inconsistency. Usually a one-time install; removal remains possible.
- **The closer the twist to 45°, the tighter it gets**, so print variation changes where the grip starts, not where it ends.
- **Open recess, no central boss.**

## Dimensions in mm

Use frame: z = 0 is the stamp's rear face, the stamp lies below it.

- **PLA stamp, back down.** Deboss backing 4.00, recess depth 2.50, continuous web 1.50 minimum; for a 3.00 engraving use 7.00 backing (the R23.5 rule).
  - Mouth Ø15.00, a 45° countersink down to Ø13.40 at z −0.80.
  - Two tabs, Ø13.40 inner edge, underside at z −1.02. Between them, two entry windows at 135° and 315°, each 46° wide.
  - Cavity Ø15.00 from the tabs to the open floor at z −2.50. No boss.
  - **Ramps.** Under each tab, two helical ramps run from the window edges to the central stop block, each falling 0.36 (slope 4.0°, below the friction angle, so the handle does not back off).
  - **Stops.** Two blocks under the tabs, 20–70° and 200–250°, end the turn at exactly 45° in either direction.
- **Clear area.** Keep Ø15.00 plus the 2.00 default edge margin (Ø19.00) inside the backing, centred on the pressing balance point (see Handle placement).
- **PETG handle.**
  - Solid Ø13.00 stub from z −2.12 to −0.80, then a 45° seat cone to Ø15.00 at z 0. The handle's outer edge meets the backing at Ø15.00, flush, with a 0.10 vertical edge, then tapers at 0.45 slope into the V6 grip (height 15.00, Ø4.00 through hole). Grip top 15.10 above the stamp, overall height 17.22.
  - Two lugs at 90° and 270°, each 40° wide, out to Ø14.60, 0.68 thick (z −2.12 to −1.44).
  - **Crush ribs.** Two triangular ribs on each lug top, at ±13° from the lug centre, 0.32 tall on a 0.80 base. One near each lug edge, so either turn direction tightens.
- **Fits.** Rib to tab clearance at the window 0.10; floor gap under the stub 0.38 (for bridge sag); radial clearance 0.20 from the stub to the tab edge and from the lugs to the cavity wall.
- **Use.** Hold the grip diagonally, drop it in with no force and turn 45°. One way locks horizontal, the standard position; the other way gives the optional vertical lock. To remove, turn back to the diagonal and lift.

## Handle placement

The [V6.1 placement rules](../V6.1/STANDARD.md#handle-placement--14-december-2026) carry over unchanged and take precedence over every other placement, backing-size and layout consideration:

1. **Even force.** The handle axis sits exactly on the pressing balance point, the area centroid of the face that touches the dough (the artwork for deboss, the backing minus the artwork for emboss). An automatic backing grows a round Ø19.00 pad there; a fitted backing shape is enlarged; a fixed backing size that cannot hold the clear area there is refused. The handle is never moved and cannot be hand-placed.
2. **The standard lock is horizontal.** The mount is never rotated, so the locked grip's long axis follows the artwork's X axis. The vertical lock stays available as an option.

## Print rules that the geometry depends on

- **Handle: A1 PETG, upright on the lugs, 0.20 first layer then 0.16 layers, 100 % infill, no supports.** The lug top (0.68) and rib top (1.00) lie on layer boundaries of that schedule. The handle has no bridges or internal cavities. Its seat cone and taper are 45° or steeper.
- **Stamp: R23.5 schedule, back down, no supports.** The recess floor prints as a Ø15 bridge, and the 0.38 floor gap absorbs sag. The tabs, stops and ramps sit above the cavity and print over that same bridge level; the ramps print as two or three layer steps.

## Design estimates, not test results

From the clamp model in [wedge.py](../../../packages/kernel/research/v7/wedge.py): each rib crushes like a 0.80 triangle on about 0.7 of contact, about 77 N per mm of crush. *e* is extra axial play from print error, positive is looser.

| Print | Ribs start to bite | Clamp at the 45° stop |
|---|---|---|
| Tight (*e* −0.10) | about 10° into the turn | 58 N |
| Nominal | about 22° | 31 N |
| Loose (*e* +0.15) | about 39° | 8 N |

Working band about −0.10 to +0.15. Pull-off is estimated at 40–60 N, limited by lug bending; turning torque at the stop roughly 40–150 N·mm. A PrusaSlicer stand-in (not the release slicer) sliced the handle in 18 min against 48 min for V6.1. Holding force, torque, wear, creep and flush seating are **not verified**.

## Review before printing

- Check the [V7 CAD audit](../../../docs/research/v7/wedge-audit.json) and the [design note](../../../docs/research/v7/WEDGE.md).
- Slice both parts in Bambu Studio with the real A1 and X2D profiles.
- Coupon check (release gate, about 7 g): print the [coupon set](../../../docs/research/v7/coupons/README.md), which is the production handle and three Ø23 receivers (nominal, 0.10 tight, 0.10 loose). Print the coupon set as two separate jobs: the production PETG handle upright on the A1, and all three PLA receivers together on one X2D plate, recess mouths down. Measure the recess-floor sag and the ramp steps, check that the handle drops in, turns to both stops and seats flush, and record which receiver fits best. If the tight or loose receiver wins clearly, move the tab underside by that 0.10 in a new revision before production.
- The exact OCCT parts come from [compile_wedge.py](../../../packages/kernel/research/v7/compile_wedge.py) with parameters in [v7-wedge.json](../../../packages/defaults/research/v7-wedge.json). Run [wedge_check.py](../../../packages/kernel/research/v7/wedge_check.py) and [sheet.py](../../../packages/kernel/research/v7/sheet.py) after every change.
- Preserve the immutable V6.0, V6.1 and V7 parts for saved projects when introducing future revisions.
