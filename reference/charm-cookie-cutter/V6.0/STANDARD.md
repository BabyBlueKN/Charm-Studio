# Handle V6.0 TwistLock · 13 December 2026

> **Superseded for new sets by [V6.1](../V6.1/STANDARD.md)** after the [independent review](../../../docs/review/v6-twistlock/REVIEW.md). Kept unchanged for saved V6.0 projects. V6.0 and V6.1 parts do not interchange.

The owner approved this geometry as the new matched-set design. Hold printing for independent verification. Retain [R23.5](../R23.5/STANDARD.md) for the cutter and other unaffected requirements and all [P1 release gates](../R23.3-P1/Charm_R23_3_P1_Verified_Profile_Standard.md). V6 replaces the V5.1 mount, handle and sideways print instructions. Never mix revisions or resize the mechanism to fit artwork.

## Dimensions in mm

- PLA stamp, back down. Deboss backing 4.00, recess depth 2.50, continuous web 1.50 minimum. For a 3.00 engraving use 7.00 backing to preserve that web. Keep the Ø29.92 envelope plus 2.00 default edge margin clear. If space is insufficient, review backing size and position or omit the attachment.
- Circular Ø29.60 mouth with a 0.42 straight pilot and a relieved taper to Ø29.20. Reverse cone Ø6.60 root to Ø11.00 head with 7.00 across flats. Four open R0.80 scallops are 0.16 deep. No rectangular slots or locating pin.
- PETG handle, upright on the insertion end. Base Ø29.92, 5.98 total including 2.28 inserted. The flat 0.16 rim seats at the rear plane. The bevel lies inside. Pilot clearance 0.15 per side, floor clearance 0.22. Grip height 15.00, through hole Ø4.00. Two integral 20.8 × 1.72 × 3.88 leaves carry R0.70 followers.
- Enter diagonally from the back. Turn 45° either way to index horizontally or vertically. Unload, reverse to the diagonal and lift. The dimple resists rotation. Continued torque can pass it because there is no hard rotational stop.

## Review before printing

Review the [section, motion and fit analysis](../../../docs/research/v6/CLICK.md) and [CAD audit](../../../docs/research/v6/click-audit.json). Check eccentricity, seam contact, pullout, accidental release, overtravel, spring stress, creep and cycle wear. Nine centered CAD fits cannot establish physical retention. Check unsupported bridges, the lip, hole and spring separation in actual printer-specific slices. Target support-free printing with 100% infill. No approved V6 schedule or physical qualification yet. Export geometry only.

The exact OCCT parts come from [compile_click.py](../../../packages/kernel/research/v6/compile_click.py). Run it with CadQuery after changes to the [parameter stack](../../../packages/kernel/research/v6/click_motion.py). Preserve the immutable V6.0 parts for saved projects when introducing future revisions.
