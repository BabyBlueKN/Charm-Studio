# Plate 24. Slide V5

Designed by Codex (LK-03, 18 December 2026) on the owner's request after plate 23; reviewed by Claude.

![Plate 23's cover beside plate 24's, and the slide shut and open](figures/cartridge5.png)

Research only. [C] calculated from CAD, [A] assumed, [E] estimated, [T] owner observation. Dimensions in mm. Plate numbers identify tests. No V5 measurements.

## Retention

[T] The [plate 23 test](TEST_SHEET_23.md) reports weak hold in PETG. The photo cannot establish whether the arms set, the shoulders rounded off or the skin stuck. [C] The actual V4 end wall was 0.75 despite the older source comment. Sliding into a stop backs that wall against the pocket. The far wall can still flex. Pulling up on the grip loads the sloped ledges, rails and hooks. The thin skin above the springs does not tie them down.

| Feature [C] | V4 | V5 |
|---|---:|---:|
| Cover end / housing end | 0.75 / 1.00 | 1.10 / 1.35 |
| Hook projection | 0.28 | 0.21 to 0.52 |
| Hook length × height | 2.40 × 0.70 | 2.60 × 1.16 |
| Notch length × depth × height above floor | 2.60 × 0.40 × 0.80 | 2.96 × 0.64 × 1.30 |
| Maximum seated overlap / after frame shift | 0.18 / 0.08 | 0.42 / 0.32 |
| Along rim / beyond 5 mm lip | 17.36 / 4.42 | 20.06 / 5.20 |

[C] The hook grows toward the free tip where the spring moves most. Its flat shoulder resists lift. Its 0.80 ramp eases entry. Both walls flex in the print plane under a closed top. [A] For 0.54 tip displacement, modulus 2000 MPa and friction 0.35, a tip-loaded cantilever gives [E] about 10 N to seat both hooks and 3.17% peak strain. Distributed contact, root stiffness and PETG set could change this substantially. Pull-out force and hand fit remain unknown.

## Drag and stroke

[C] Keep the exact V4 bolt and 4.20 × 2.30 window, 0.10 track side gaps, diagonal rib, 1.00 ledges and 0.10 button side gaps. Increase nominal slope clearance from 0.08 to 0.10. The beam retains a 0.40 slit. Bump deflection falls from 0.17 to 0.13, with [E] 0.78% beam strain. Match both V cuts to the bump slope to limit free motion. A sideways push can wedge the flanges or cock the bolt. The [friction model](data/cartridge5.json) still predicts high loads in adverse contact positions. Test with the nose unloaded first.

[C] V4 nominal travel 3.30 leaves only 2.95 after reversing through groove and track play alone. V5 adds 1.30 button travel along the rim and 0.78 bolt travel outward. The rest of the length increase backs the stops and hooks. From 4.08 subtract twice the per-end allowance of 0.497 (rounded). This includes groove normal gap projected onto travel, button and frame side shifts, plus the 0.60 drive ratio times track, frame and centered click float of 0.10 each. Result **3.087 travel and 0.583 open clearance**. This translation model excludes yaw, deformation, print error and partial clicks. Push to both stops.

## Evidence

[C] Run `cad/cart5_check.py` with CadQuery to regenerate [checks](data/cartridge5.json) and [coupon parts](coupons/). All 34 checks passed. The straight rim and each loose part have one valid solid and a closed mesh. Across 17 positions only the click presses. Minimum distances include 0.078 button to cover outside the click, 0.099 button to bolt, 0.090 bolt to cover and 0.150 to the seated stamp. Checks sample bolt feed, button entry, compressed insertion over the installed bolt and release. The bent walls use ruled sections following an assumed cantilever curve, leaving 0.053 at the throat. Checks probe each shoulder after frame shift, stops, grip lift and downward push, and stamp capture at ±0.80 after play. Rigid interference shows load paths only.

[A] Slice mode `cart5` in `scripts/slice-coupon.ts` targets A1, 0.4 nozzle, 0.16 layers, Bambu PETG HF (GFG02), solid fill and no supports. Codex could not slice in its sandbox; Claude sliced it headless: **success, 25 minutes, 3.9 g of Bambu PETG HF, no warnings** [C, Bambu Studio's prediction]. Not printed. Inspect the window bridge, skin over the 0.40 spring gap, ledge over the beam, hook ramps, first-layer spread and upright button adhesion before testing. See [assembly](TEST_SHEET_24.md).

## Claude's review (18 December 2026)

- Re-ran `cad/cart5_check.py` independently: **all 34 checks pass** [C], the same numbers as Codex's.
- The hooks print without support: each starts at the bed as a ramp (0.52 out over 0.80 up, about 33 degrees from upright), then a flat top that catches the notch's ceiling [C].
- The parts lie as on plate 23 (cover right side up, button on its end, bolt on its side).
- Watch points: the bent hook passes the pocket wall with only 0.05 to spare [C, assumed bending shape]; snapping in bends the end walls about 3.2 % once [E], within PETG's range but not by much. The cover can lift about 0.14 before its hooks catch.
- The price: 20.1 along the rim instead of 17.4, and 5.2 beyond the rim instead of 4.4, mostly for the longer travel (4.08 drawn, about 3.1 after play) and the larger hooks. Not yet placed on the 84 outlines; the coupon is a straight rim, so it tests the cover and the slide, not the stamp lock.
