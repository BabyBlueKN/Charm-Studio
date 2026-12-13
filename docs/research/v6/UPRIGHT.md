# Handle V6 · Upright printing study

[Outer seat dimensions](seat-edge.png) · [Assembly section](seat-section.png) · [Bearing footprint](seat-ring.png). The intersection of the two CAD seating faces in seat_views.py confirms 14.58 mm² nominal area.

**Review before slicing.** Place the PETG handle socket down. The conical PLA boss belongs to the unchanged stamp. This is a CAD proposal for the A1 0.4 mm process. Support-free manufacture and retention are unverified.

![Print and assembly views](upright.png)

![Before and after sections](upright-sections.png)

| Section in mm | Previous | Upright candidate |
|---|---:|---:|
| Maximum flat socket closure | 9.00 | 3.20 |
| Unsupported radial step at the seat | 1.55 | 0.35 |
| Flat bearing width beyond the recess | 1.25 | 0.20 |
| Side clearance at the mouth | 0.30 | 0.15 |
| Neck thickness at shoulder transition | 3.00 | 3.60 |
| Nominal bed contact in mm² | 214.84 | 209.40 |

The 45° socket roof starts 0.30 above the boss tip and narrows over 2.90 height. The first version with a slimmer shoulder had 1.196 minimum clearance between the roof and grip skin. The fuller shoulder gives 1.373 by OCCT face distance. The roof tool clears the bore by 3.95. The unchanged Ø4 through-hole is centered 7.50 up the 15 grip. At equal moment, a simple solid rectangular section predicts a 31% drop in nominal neck bending stress from the squared thickness ratio. This does not predict interlayer adhesion or fatigue.

The 2.30 high skirt expands at 43.39° from vertical. The entry opens by 0.20 radially over the first 0.20 to relieve first-layer flare. Running clearance at the keyed entry remains 0.30 per side above that lead. The 0.20 floor gap, 4.00 backing, 2.50 recess and Ø8.40 to Ø5.60 boss remain unchanged. The remaining backing is exactly 1.50. No overlapping cuts are permissible there.

**Seat trade-off.** A full bevel would remove flat bearing against the stamp. The proposed 0.35 horizontal step spans the 0.15 clearance plus a 0.20 bearing ring. A 0.20 high vertical band precedes the 1.05 × 45° bevel and 0.40 high outer rim. Nominal seat contact falls from 95.23 to 14.58 mm². A centered 60 N press would average 4.12 MPa on that ring assuming uniform contact. Verify full circumferential contact, crushing, rocking and edge wear. A 0.15 combined radial error could bind the taper. A distorted edge may prevent full seating.

**Main print risk.** Even a 0.10 mm course on the skirt advances approximately 0.095 radially. At the seat transition that plus the step can require roughly 0.445 outward travel between adjacent contours. A 0.42 line could lose overlap entirely. The actual native paths must show continuity and support around the full transition. Reject an isolated outer perimeter, sagged seat, obstructed socket or excessive first-layer expansion. Review the circular bore crown, 3.20 roof closure, internal seam and grip root separately. No prediction of automatic bridging or approval to print.

## Verification and next gate

[CAD and checks](../../../packages/kernel/research/v6/upright.py) · [parameters](../../../packages/defaults/research/v6-upright.json) · [results](upright-audit.json)

The model retains the original Ø25.50 envelope, 18.95 upright height and outer grip width. The old model remains available in [the previous comparison](cone-print.png). OCCT validity, single shell, positive volume, self-intersection and watertight tessellation checks passed. The original stamp was used for seven centered insertion heights including seated entry and nine angular positions. The outer surfaces are circular and the internal tool contains the original full cone throughout rotation. Both quarter-turn alternatives use the same ±45° path from the diagonal. A 0.05 straight lift interferes at all four intended indices. The unchanged nominal conical contact does not provide controlled preload, positive stops or reverse retention. The free-to-rotate joint is unsuitable for service. No approved zero-gap fit.

Reproduce with the [study environment](README.md) and run the following from the repository root.

```powershell
python -B packages/kernel/research/v6/upright.py
python -B packages/kernel/research/v6/upright_view.py
```

After owner approval only, check the actual native A1 0.4 profile with Generic PETG, Textured PEI, 100% infill, Arachne and removable supports disabled. Develop an upright layer schedule. Do not reuse the sideways ranges. Inspect the actual toolpaths before considering any physical coupon. Retain all P1 gates. No release files, preset changes, application integration or physical tests in this study.
