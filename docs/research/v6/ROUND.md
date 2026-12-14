# V6 round mount · Double-flat fit study

**Preferred direction for further development. Hold for reverse retention and preload.** The outer spring arms and sector tracks are gone. One circular pocket, a headed boss and two internal catches fit a 20 × 20 × 4 test backing. The earlier [four-track review](README.md) is retained for comparison.

![Round mount](round.png)

Insert at 45° relative to the upright artwork, viewed from behind. Turn clockwise 45° for horizontal or counterclockwise 45° for vertical. Reverse to the diagonal and lift. Two opposing flats balance the head and permit one common insertion angle without four entry cuts. A single flat would give uneven bearing. A plain cone with no projecting shoulder would allow straight pull-out.

![Central section](round-section.png)

## Dimensions and load path

- The circular recess tapers from Ø14.70 to Ø10.20 over 2.40 mm. This leaves 1.60 mm backing nominal. The mating cone has 0.20 radial clearance and 0.16 floor clearance. The outside flange seats on the rear face. The cone guides entry and limits lateral travel after clearance closes. It does not compete with the flat axial seat.
- The Ø6 head is 1.04 thick and 4 across flats. Beneath it a Ø4 neck tapers toward Ø3.60 at the floor. A central 4.623 × 1.60 crossbar reinforces the neck and stops rotation against the 4.40 wide socket entry. The head remains flush for rear-down printing.
- The handle has a Ø6.40 blind chamber with 0.30 tip relief. The two lip surfaces rise 0.12 over 1.10 to a flat contact land. Minimum lip thickness 1.08. The rigid lands nominally touch the head underside at the seated position. The model specifies no elastic interference. A loose pair can rattle and a tight pair can bind.
- The Ø17.60 flange has one tangent flat at the grip edge for sideways printing. The taper stays circular. The Ø14.70 opening lets the flat clear the mouth at tangency. Shoulder corners are clipped at the flange radius. Grip height 15, centered Ø4 bore and smooth shoulder profile retained. The shoulder stands 1.30 above the rear face.
- The round handle occupies 1,458 mm³ versus 2,568 for the four-arm handle, about 43% less solid volume. Required nominal sweep diameter drops from 35.36 to 17.60. No slicer estimate. Check the sideways blind chamber, circular overhangs, shoulder, head support and first-layer expansion before any claim of support-free printing.

## Evidence and remaining risk

[OCCT results](round-audit.json) · [model and checks](../../../packages/kernel/research/v6/round_study.py) · [dimensions](../../../packages/defaults/research/v6-round.json)

Both solids passed the existing validity, self-intersection and mesh checks. The centered path check covers 1,448 samples at 0.25° including reverse and opposite indices. For turn θ from the diagonal, stop half-span is 2.31127 sin θ + 0.80 cos θ. It increases to 2.20 at 45°. The round head fits the chamber throughout and the chamber floor stays at or below the head underside. OCCT checked nine angles and six lift positions, with positive interference at both 0.25° overruns and at 0.05 straight lift from either stop.

At 0.20 clearance, projected capture totals 2.61 mm² with only 1.66 mm² on the flat lands. At the earlier 12 N pull screen this implies 7.24 MPa average bearing before local bending, poor sharing or layer weakness. The flats retain more bearing with smaller clearance but lose print tolerance. At 0.10 and 0.25 clearance the flat area is 1.96 and 1.51 mm² respectively.

**The hard stop only resists turning farther.** A reverse twist can return to entry without passing a detent. A 0.05 mm change in stop width per side can shift the stop roughly 2.7° from the nominal angle. The small lever arm and concentrated stop load make this a poor location to guarantee 1° indexing. Evaluate a broad, shallow indexing feature at the outer seat, keeping the central head for capture. Require a distinct release torque and measured preload before approving a fit. No full-stamp clearance, fatigue, slicing or physical qualification has been performed. No V5.1 changes or manufacturing exports.
