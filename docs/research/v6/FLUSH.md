# V6 concealed seat · CAD review

![Seat comparison](flush-compare.png)

**Nominally flush, unqualified for manufacture.** The previous exposed bevel and horizontal print step have been removed. The Ø23.00 handle wall now meets the rear of the stamp at a right angle. The top of the base remains 1.65 mm above that plane. The contact is entirely inside the recess. The wider Ø25.50 flange and narrow flat lip are superseded for this experiment. Use the two revised components together.

![Seat details](flush-section.png)

From the rear datum to 1.00 mm depth both parts taper at 45°, from Ø23.00 to Ø21.00. The stamp continues to Ø18.60 at 2.50 depth at 38.66° from vertical. The PETG skirt continues at 45° to Ø18.40 at 2.30 depth. This leaves 0.26 radial clearance at the foot and 0.20 below it. The 4.00 backing retains exactly 1.50 under the recess. The boss, two flats, Ø4 grip hole and grip height remain unchanged.

The common surface measures 97.74 mm². Its axial projection is 69.12 mm² versus the previous flat ring's 14.58. The tapered contact also pushes radially into the PLA rim. Check the remaining 2.50 mm rim on this coupon for splitting and crushing. The 1.00 mm radial bearing width replaces the former 0.20 flat seat.

![Installed, exploded and upright](flush.png)

## Limits and process review

- Keep the PETG handle socket down on A1 0.4 and the PLA Basic stamp rear down on X2D AUX 0.4. Both new profiles grow by at most one layer height radially per layer. The handle has 210.79 mm² nominal bed contact and no unsupported horizontal outer ledge. No removable supports are designed in.
- That slope check excludes bridges. Check the 3.20 mm socket closure, Ø4 bore crown and stamp recess closure. The radial span between the Ø5.60 boss root and the floor edge reaches about 6.60 mm at the flats. A straight path grazing a flat can span about 17.8 mm across the Ø18.60 pocket. Actual extrusion order, anchors, sag and first-layer expansion need inspection. No support-free printing claim before slicing and qualification.
- The rigid outer seat and inner catch share one axial datum. Changing only the mouth radius by −0.05 or −0.10 mm raises the aligned handle by the same amount and prevents rotation to the intended index. A positive error of either magnitude leaves a radial seam at the nominal datum. There is no automatic fit compensation. Measure both diameters and the actual seat depth before selecting a matched coupon. Do not silently offset production geometry. Positive indexing, preload and reverse retention remain unresolved.
- Centered rotation is geometrically possible because the seat is axisymmetric and the internal cavity contains the full cone. Selected CAD intersections confirm insertion, turning and straight pull capture. They do not establish a working lock. No slicing, native profile audit, round trip, physical testing or application integration. Keep R23.5 and P1 unchanged.

[Parameters](../../../packages/defaults/research/v6-flush.json) · [OCCT generator and checks](../../../packages/kernel/research/v6/flush.py) · [Measured results](flush-audit.json)

With the [research environment](README.md), run `python -B packages/kernel/research/v6/flush.py` and `python -B packages/kernel/research/v6/flush_views.py`. The annotated sections show the reviewed nominal revision. Check annotations again if dimensions change.
