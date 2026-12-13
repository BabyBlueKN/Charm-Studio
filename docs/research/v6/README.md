# Charm Handle V6   /   Zero-Gap TwistLock

**Design review 02 · 13 December 2026 · Decision requested for interface coupons only**

Four PETG spring arms turn under four PLA ledges. A 45° clockwise turn draws the rigid center and corner seats down, passes a crest and ends against a stop. The Ø6 boss locates the grip and supports the print. It carries no locking teeth. A quarter turn of the same loose handle selects vertical installation.

**Recommendation** — Test this interface first as a flat-backed button. Hold both complete handles. The one-piece print has unsupported starts or overhangs, the slide alternative can back out, and process variation could erase the detent. No assembly is qualified. A nominal zero seat gap is a design condition, not a measured result.

![Assembly and indexing](operation.png)

[Dimensions](dimensions.png) · [Sections](section.png) · [Cam detail](track.png) · [Printing and coupon layout](build.png) · [Split alternative](fallback.png) · [CAD audit](audit.json) · [Motion data](motion.csv) · [Tolerance sweep](screen.csv)

## Baseline and down-selection

Remote main matched 23ba5c4. The R23.5 merger b5ad53c, standards branch bf6330a and current index retain V5.1. R24 is a proposal. The local multilevel integration branch had no reference changes. R23.5 supersedes the historical kit. Main still uses R23.3-P1 for these parts in packages/defaults/src/index.ts and packages/kernel/src/occt/handle.ts, including a straight 2.2 pin, 2.25 socket and 3 grip hole. No code path or preset was changed. Preserve V5.1 and older saved projects independently.

Inspected both reference drawings, STLs, mesh audit and project trace. The unbored V5 fixture and 20 square boss coupon are closed volumes of 1,251.235 and 1,315.864 mm³. The stamped rear and adhesive plate have no mechanical pull-off catch. A square shoulder rotating 45° would span 20.79 across a 15 opening. V6 therefore moves the grip above the rear face on a new flange. The 14.70 width, approved cubic shoulders, 3 neck, 15 exposed rise and circular Ø4 through at 7.50 remain. The upper swell is a spline approximation using V5 stations, with rounded crown. The shoulder is now 2.80 above the backing. Overall installed rise is 17.80. V5.1 and V6 parts cannot mate.

| Mechanism | Quantitative check | Decision |
|---|---|---|
| A · boss bayonet | At R3 each quadrant has 4.71 arc length. Equal entry and catch share at most 2.36 each before stops, fillets and clearance. Four 18° contacts at R3 have only 0.94 arc each. A 0.12 N·m twist requires 40 N tangential there. | Opposing lugs improve individual width but still need both entry pairs. Local head enlargement helps shear while enlarging the blind socket. A conical seat plus rigid shoulder competes for the axial datum. Keep a solid boss. |
| B · interrupted thread | 0.32 draw in 45° implies 2.56 lead per revolution. A 0.08 height error shifts an unconstrained stop by 11.25°. In a 2 deep cut, 0.96 tooth plus 0.84 lip leaves 0.20 for rise and clearance. | A hard stop still needs a spring. Narrow segmented flanks trap debris and lose usable engagement at the entries. |
| C · compliant central bayonet | At equal section a 4 long finger needs about 18 times the force of a 10.5 arm for equal travel. Peak bending stress scales with inverse length squared. | Move compliance into longer accessible PETG arms. Avoid a permanently strained PLA catch. |
| D · separate base and sliding grip | Straight route collided by 22.29 mm³ at 5 travel on the first base. Diagonal compound taper clears six sampled positions. The extra joint adds 0.12 side and 0.20 bottom allowance and 1.20 height. | Better bed contact. No captive slide latch or demonstrated wedge preload. Reverse sliding, bridge sag and reduced section at the corner preclude selection. |
| E · outer cam tracks with integral flexures | Four contacts at mean R10.85 need 11.1 N total tangential for 0.12 N·m. The boss remains full section. The working face stays intact. | Preferred coupon. More footprint and exposed slots, but retention, spring action and rigid seating can be measured separately. |

A [spring-loaded bayonet precedent](https://patents.google.com/patent/US6226068B1/en) illustrates draw-down on inclined tracks. Here the reverse flank provides a geometric barrier even with zero friction. Published [printed PETG creep measurements](https://pmc.ncbi.nlm.nih.gov/articles/PMC12349189/) support testing orientation and sustained strain. Neither source establishes properties for these spools or validates this geometry.

## Interface definition

![Critical dimensions](dimensions.png)

Use rear view +Y up in readable artwork coordinates. At each index start 45° counterclockwise from the desired finish, align all windows, lower straight to the rigid seat and turn clockwise. Stop after the crest. To remove, unload the grip, reverse 45° and lift straight. Never lever the grip sideways to release. The reverse shoulder is a detent, not an independent safety latch. If the torque trace has no distinct peak or a toe misses its window, reject the pair.

![Section and foot](section.png)

- Rear seat Z0, dough face Z−4. Center moat Ø9.80 to depth 2.18. Ø6 boss is flush. PETG pilot Ø9.20 outside, Ø6.40 bore, 1.88 reach, 0.20 lead chamfers. Both end gaps 0.30. Increasing boss height by 0.18 brings the pilot and all feet to one plane for the face-down trial.
- Each sector spans −9° to +56° relative to its own radial datum, window +34° to +56°. Stem radial range 8.25–9.80, toe through 11.70, 18° wide. Running slot 8.05–10.00 and track outer radius 11.90. Engagement 1.70. Toe thickness 0.96. Free throat 0.92. No taper on the seat.
- On the +Y track X increases during locking. Lip depth 0.84 at X−5.40 rises to 1.16 at −2.15 then falls to 1.06 at −1.85. Entry draw is 0.32 and reverse climb is 0.10.
- Independent flat seats take compression. Flexure undersides are intentionally relieved 0.44, leaving visible open slots outside the seating lands. There is no continuous cosmetic skirt. If zero visible space includes the flexure windows, this candidate fails that aesthetic requirement. The pilot can take lateral force after its radial clearance closes. Friction and track walls carry initial lateral loads. No centering force is guaranteed within the clearance.

![Cam and track](track.png)

## Geometry evidence and bounds

[Source](../../../packages/kernel/research/v6/model.py) · [Parameters](../../../packages/defaults/research/v6.json) · [Checks](../../../packages/kernel/research/v6/check.py)

OCCT validity, positive volume, one solid and one shell, self-intersection analysis, watertight tessellation, consistent winding and edge multiplicity two passed on the coupon, free handle, button, split base and sliding grip. The mixed-surface grip initially aborted the OCCT self-intersection operation. The successful pass used a NURBS conversion for both grip bodies. A two-lug, 0.25 clearance variant received a basic validity check only. All drawings use CAD projections. Loaded sections translate the toes and extend stems without deforming the arms.

The 1,464-row path file covers installation and removal at all four indices in at most 0.25° steps with added flank events. Fourfold symmetry makes the local path identical. At each angle intersect the toe angular interval with the lip and bound X by the extrema of −r sin θ at both radii and endpoints. The deepest point is the crest clamped to that interval. This bounds the entire ramp continuously since its other segments are monotone. Peak required displacement 0.24, locked 0.14, travel reserve under arm 0.20, toe floor clearance 0.28 minimum and 0.38 locked. The entry has 2° or 0.288 tangential clearance per side at R8.25.

OCCT sampled ten angular positions of a displaced toe and five lift positions each at horizontal and vertical entry. The insertion window is prismatic over the full depth and the pilot is circular throughout. The complete locked button clears the rigid coupon. Free toes interfere deliberately at lock and 0.25° overrun hits the stop. These are centered, rigid-envelope checks. They do not prove elastic contact, eccentric insertion, stop sharing or freedom from binding on rough prints.

| Critical section | mm | Disposition |
|---|---:|---|
| Solid floor under tracks / moat | 1.60 / 1.82 | Above 1.50 nominal, only 0.10 track margin |
| Coupon edge / ligament between moat and track | 2.10 / 3.15 | No receiving groove here |
| Pilot wall / chamfered rim | 1.40 / 1.00 | Inspect thin perimeter ends |
| Stem / toe / minimum lip | 1.55 / 0.96 / 0.84 | Toe and lip roughly two 0.45 lines if oriented across paths |
| Arm section / anchor width / inside blend | 2.36 / 2.00 / R0.396 | Slot 0.70. Recheck layer seams and root notches |
| Split base below rail over socket | 1.15 | Additional weakness in D |

These are feature-specific section checks. No global wall or as-sliced perimeter guarantee. Sharp stop and hook transitions remain stress raisers. A larger toe fillet consumes track clearance and requires a matching relief and another sweep before release.

For product compatibility reserve a Ø35.36 cylinder on a solid backing, based on 25 square corners at R17.678. Add placement and print tolerances per actual job. The offline screen rejects a 28 square, a mock 3.80 × 2.05 groove in the envelope and an interfering working-face cut. A plain 36 square passes nominally. The smaller 28 test fixture deliberately allows corner overhang during rotation with empty space around it. A 20 coupon cannot contain Ø23.8 tracks. No customer artwork or DuoLock assembly was supplied for job-specific validation. Pass the actual recessed backing and swept receiver and lever solids before adoption. Reject unsupported orientations explicitly. Never shrink, silently rotate, change the outline or move artwork. The conservative cylinder may reject valid partial sweeps.

## Loads and qualification hypotheses

All loads below are design assumptions pending instrumented dough trials. Use 30 N central press, 6 N sticky withdrawal, 2 N lateral at 18 mm, 0.02 N·m reverse disturbance and 0.06 N·m forward twist. For scale, 6 N over a Ø60 stamp corresponds to about 2.1 kPa average adhesion. Measure actual peaks with the largest intended artwork, dough and fondant. Raise the tests if twice measured peaks exceed these values.

| Separate test | Proposed threshold | Check |
|---|---:|---|
| Compression / axial retention | 60 N / 12 N | No fracture or pull-off. Measure gap under normal load separately |
| Rocking / forward stop | 72 N·mm / 0.12 N·m | Both axes and senses for bending, no damage or slipping |
| Reverse disturbance | 0.040 N·m minimum | No escape wet, dry or after aging |
| Deliberate installation / removal | ≤0.18 N·m each | Initial usability cap, about 12 N at a 15 mm lever. Verify with users |

The factor of two is a screening margin on assumed independent service cases. No certified ratings. Follow with combined 6 N pull and 36 N·mm rocking while applying reverse disturbance. Reject any disengagement.

- **Spring**. Assume effective PETG modulus 1,500 MPa, range 800–2,000, rectangular cantilever b=4.45, h=2.36, L=10.50. With k=Ebh³/(4L³), each arm gives 18.95 N/mm. Four arms predict 10.61 N seated and 18.19 N at crest. At 800 MPa, clamp falls to 5.66 N, below assumed withdrawal. Nominal axial opening at 12 N after seat unloading is approximately (12−10.61)/(4k)=0.018 mm. At 800 MPa and 0.02 residual travel, even 6 N gives about 0.128 mm. **The worst case fails the gap target.**
- **Local stress**. With assumed concentration factor 1.6, 1.5 E h δ/L² times that factor gives 10.8 MPa seated, 18.5 at crest and 24.7 at +0.08 error. At 2,000 MPa the last becomes 32.9. A provisional 25 MPa short-term screen and 10 MPa sustained caution level are assumptions, not material data. Locked stress already merits creep testing. A load shifted 1.5 toward the root raises prescribed-deflection stress by about 36%. Peak end slope about 2° can change contact height by 0.06 across half the toe. Nonlinear contact and layer strength are unresolved. No calibrated FEA solver or spool-specific curves were available.
- **Bearing and pull**. Overlap per toe is π(11.70²−10²)/20 = 5.79 mm². At 12 N equally shared, bearing is 0.52 MPa. A single 12 N toe gives 2.07 MPa or 20.7 if just 10% bears. At the R9.8 root, width 3.08 × 0.96 gives 4.06 MPa average shear for one loaded toe. A 1.05 lever gives about 26.6 MPa bending before notch amplification. PLA lip at width 3.74, thickness 1.06 and the same lever gives 18.0 MPa before local concentration. Poor sharing could crack the lip or split a toe. Destructive pull-off testing is essential.
- **Torque**. Ideal ramp contribution T=ΣF r tan α. At the crest with R11.7, 0.32/3.25 entry and 0.10/0.30 reverse slopes give about 0.021 and 0.071 N·m respectively. Friction at radii 10.85 and an assumed 8 for the seat adds about 0.034–0.103 N·m for μ=0.10–0.30 at peak. Approximate install 0.055–0.124, removal 0.105–0.174. A worn pair with 0.02 preload and half-height detent gives only about 0.010 N·m geometric resistance. Test wet with no friction credit. At 0.12 N·m forward stop a lone toe sees 11.1 N, about 3.35 MPa over its 3.45 × 0.96 end before stress concentration.
- **Bending and shear**. A 36 N·mm moment across a 20 mm couple adds 1.8 N on one side. Ideal 10.61 N clamp over an 8 mm effective seat radius gives an upper rocking scale of 85 N·mm, falling to 12 with 0.02 reserve. At 60 N on 100 mm² assumed effective lands, pressure is 0.60 MPa. A full 4 N side load at the 2.18 boss tip gives 32M/(πd³)=0.41 MPa at Ø6, about 0.82 with factor two. Putting the entire 72 N·mm through that root would instead give 6.8 MPa with that factor. The 14.7 × 3 neck has weak-axis modulus 22.05 mm³, giving 3.27 MPa at 72 N·mm before a factor of two. Also inspect the Ø4 bore and layer seams. These estimates omit prying, warped seats, impact and interlayer peel.

## Fit and wear

Initial 8.65 arms and 0.10 preload yielded zero unflagged rows in 5,184 trials. Longer arms, a wider anchor envelope and an added 0.32 rise yielded 20 unflagged combinations of 6,480. This is a deterministic parameter grid, not a success probability. It checks simple fit and stress conditions only. The retained row uses 0.20 radial, 0.14 preload, 0.10 detent, 45°, 9° half-width, 0.96 toe and flat seat. 30° and 40° shorten this ramp. A 5° mating taper consumes 0.164 radial over 1.88 and 15° consumes 0.504. The short chamfer eases insertion without a second rigid axial datum.

Allow 0.16 radial loss as an exploratory budget of 0.06 contour error, 0.04 differential shrink, 0.04 residual first-layer flare and 0.02 texture. The four starting fits then leave −0.06, −0.01, +0.04 and +0.09. Calibrate both machines and measure seam high spots. Keep zero extra XY offset. Measure actual elephant-foot correction before changing profiles.

Assume ±0.08 combined axial error after calibration and 0.04 equivalent loss from wear or relaxation. Residual preload travel is 0.02–0.22 and peak possible travel 0.32. Floor reserve after 0.16 combined errors is 0.12. Nominal reverse free motion is asin(1.85/11.70)−9° = 0.098°. Just 0.20 tangential play at R10.85 adds 1.06°, enough to exceed target. Nominal clearance alone cannot establish backlash. A 0.24 layer can quantize a surface by ±0.12 and erase the 0.10 crest. The assumed ±0.08 budget requires a separate fine-layer experiment. Inspect differential shrink and cam height around all four tracks. Do not average away one high stop.

## Prototype order after approval

![Build study](build.png)

1. **Metrology pair**. One 28 × 28 × 4 PLA coupon centered rear down and one separate 25 × 25 PETG test button flat top down. Compare to the existing 20 square fixture for boss print quality only. CAD volumes 2.678 and 1.601 cm³. Button saves 37.7% of the complete handle solid. Keep all tests away from food. No sliced time, spool consumption or purge estimate exists.
2. **Fit bracket**. Reuse the measured stamp. If tight, try 0.25 pilot/track running allowance with a matching new coupon where track radius changes. If loose, test a 0.15 pilot on a button first. Change only one fit per comparison. Try one lower-preload button by increasing throat 0.04 and preserving tip coplanarity through pilot reach. Recheck floors and rerun CAD before any changed pair. Reject a missing detent before producing replicates.
3. **Repeatability**. Three selected PLA coupons and three PETG buttons from separate bed positions. Cross-fit all nine pairs at 0° and 90°, also inspect opposite indices. Record install and release torque versus angle, contact transfer on all lands, toe wear, axial gap by indicator and edge feeler at four sides, reversal under ±0.01 N·m and rocking under service loads. Nominal zero, maximum 0.05 gap, ≤1° backlash, no perceptible rocking, cracks, whitening, retained debris or permanent set. Require both axes to pass individually. Investigate >10% difference in median retention or torque.
4. **Endurance**. Measure at cycles 0, 10, 50 and 100, then 250 and 500 on finalists. Alternate indices, dry and intended hand-wash conditions. Log water temperature, detergent and drying. Include locked 24 h and 7 day dwells and unloaded recovery. Reject >15% loss of measured clamp or any failed threshold. Section failed parts and inspect PLA layer cracking and PETG whitening. Use separate sacrificial samples for destructive limits. Full grips require another review and verified support-free path first.

X2D AUX Bowden 0.4 white PLA Basic GFA00 for the stamp coupon. A1 0.4 white Generic PETG GFG99 for the button. Use 100% fill, Arachne, Textured PEI, supports disabled. Retain P1 complete profile audit, native reopen/save, effective assignments and slice checks. Keep MAIN 0.2 Tough+ for future relief jobs under the existing mixed-nozzle gate. The V5.1 schedule is excluded. Check fine local layers around the crest, 0.84–1.16 depth band, 2.40 pocket closure, actual line widths, tool starts, bridges, bed contact and unsupported islands. Reconcile all changed ranges with the stamp transition before any full job.

The inverted button starts on a broad flat surface, but each toe has a 1.90 outward ledge. Reject curling, disconnected starts or missing paths. On the stamp, inspect the annular 1.90 span and sector roofs up to 3.85 radial width plus diagonal paths. On a sideways one-piece handle, the grip edge starts 5.15 above the outer edge. Feet down, the center sleeve and toes start together but the rigid corners extend to R17.68 above empty space. Neither orientation is cleared. Finer 0.2 hardware cannot repair a floating island. Preserve the circular hole and inspect sag in both builds.

![Split fallback](fallback.png)

The diagonal slide solves one insertion collision but sacrifices retention certainty. Its 45° sides and slight longitudinal taper ease assembly. Nominal side clearance remains at the blind end. The design needs an independently retained, preloaded slide before further consideration. Check the roughly 7 mm channel roof and the isolated tongue start on the sideways grip. Neither split component is qualified.

## Reproduction and release boundary

From the repository root with Python 3.12, CadQuery 2.8.0, cadquery-ocp 7.9.3.1.1, Trimesh 5.2.5, NumPy, SciPy and Pillow 13 on Windows, run the following with the study virtual environment active.

```powershell
python -B packages/kernel/research/v6/check.py
python -B packages/kernel/research/v6/draw.py
python -B packages/kernel/research/v6/dimensions.py
```

Drawing labels and witness points describe this revision. Update them when changing dimensions. All evidence is self-review. Independent engineering review, production approval, profile audit, native round trip, slicing and physical qualification remain open. No manufacturing files, production defaults, migration or UI integration are authorized by this report.
