# V6 · Rounded indexing study

[Installed, loose and underside views](preview.png) · [Exploded entry view](exploded.png). The contrasting colors identify the two CAD components. The installed view uses the prescribed spring displacement.

**Decision — hold for reverse retention and printability.** This is a revised CAD experiment, not an approved attachment. It replaces the previous rectangular stop bar and matching tight slot with round stops, two flexible bridges and shallow spherical seats. The tapered circular recess remains. [Model](../../../packages/kernel/research/v6/soft.py) · [parameters](../../../packages/defaults/research/v6-soft.json) · [audit and load cases](soft-audit.json).

![Assembly](soft.png)

## How the joint works

Viewed from the rear, insert at 45° to upright artwork. Turn clockwise 45° for horizontal or counterclockwise 45° for vertical. Two rounded pads deflect under the head then rise into opposing spherical seats. The springs pull the flange toward the rear face. The head resists axial pull. Two rounded lobes limit forward travel. Reverse to the entry diagonal before lifting. This works in the centered CAD path only.

![Sections](soft-section.png)

The Ø6 trial left a Ø3.8 neck and a 0.083 mm geometric drop in the contact study. The Ø8.4 × 0.96 head with 5.4 across flats permits a Ø5.2 root and a predicted 0.116 mm drop. Nominal circular root bending section modulus rises by (5.2/3.8)³ = 2.56 before considering lobes or notches. The larger head still touches the build plane. Radius 0.60 rounds the head corners. A 6.00 entry leaves 0.30 per side. The Ø23 mouth tapers to Ø18.6 over 2.50, leaving exactly 1.50 backing in the 4.00 coupon. The boss rises 2.50 flush with the rear. There is no remaining allowance for deeper cuts or opposing artwork at the floor. The flange is Ø25.5 with a 1.65 rise below the original 15 high grip and Ø4 hole. Reserve at least Ø25.5 plus print variation and hardware clearance. The 28 square coupon has no artwork or DuoLock. The previous 20 square coupon no longer fits.

A 22 mm flange trial with 2.2 wide bridges, 10.72 equivalent span and 0.09 installed travel predicted 0.074 mm opening at 6 N with −0.08 stack error. The revised bridges are 3.8 wide × 1.07 thick, supported at both ends with 13.65 nominal centerline span. At nominal modulus the revised version reduces that opening to 0.018 mm. The price is a larger rear recess and a wider unsupported span.

## Evidence and limits

The free solids passed OCCT validity and self-intersection checks, single shell, volume and watertight mesh checks. The initial spherical tessellation had degenerate pole triangles. Reorienting the sphere axes moved those poles outside the contact patches. Run python -B packages/kernel/research/v6/soft.py in the environment described in [the first review](README.md).

- Sampled 181 positions at 0.25° over the symmetric 45° turn on a 0.01 contact grid. Selected OCCT checks cover both rotation senses with 0.01 extra displacement, six insertion heights, all four seated indices and 0.05 lift interference with fixed pad position. The rear seat has zero nominal gap. This is prescribed motion, not a solution for the deflected solid. The model translates the contact strips as a proxy. Full elastic contact and eccentric insertion remain open.
- Required pad travel peaks at about 0.246 and falls to 0.130 at lock. Even the flat upper bound of 0.26 leaves 0.15 to the floor before tolerances. Nominal roof clearance is 0.30. The stops contact at 47.17° from entry. Overrun by 0.25° beyond that interferes in CAD. The 2.17° margin is not a backlash guarantee. At the intended 45° the stop margin is only 0.079 mm per side. Excess material here can block indexing despite the generous entry. Physical ≤1° backlash remains unverified.
- Fixed-ended central-load estimate for both bridges uses k = 32 E b h³/L³ and peak stress = 12 E h δ/L². At 1,500 MPa effective modulus k is 87.9 N/mm. The ±0.08 axial error bracket gives 4.40–18.47 N clamp and 17.2–33.7 MPa peak bending before local concentrations. Nominal clamp is 11.43 N. At 800 MPa and −0.08 the predicted 6 N gap is 0.078 mm, exceeding 0.05. The nominal 25.46 MPa peak already exceeds the earlier 25 MPa provisional screen. Widthwise bending, variable chord length, off-center contact, wear, creep, printed anisotropy and root stresses need measurements.
- Differencing spring energy over the reverse ramp gives approximately 16 N·mm nominal geometric release resistance. Even the strongest modeled case reaches only 31 N·mm versus the proposed 40 N·mm target. Do not count friction toward this shortfall. A shallow rounded seat alone is insufficient evidence of a reliable lock. Investigate moving indexing to a larger radius before adopting this design.
- No slicing, physical tests or qualification. Inspect the 16.8 chamber roof, two bridges, circular flange start, build-plane contact, trapped debris, rear-down recess and 0.13 pocket depth before considering a complete handle. An axial layer thicker than the pocket may erase the feature. Support-free printing and repeated washing remain open. Existing P1 and approval gates apply.
