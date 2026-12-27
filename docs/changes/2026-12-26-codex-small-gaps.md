## Changelog

### 2026-12-26 - Small gaps in Prepare, engine only

Open a gap under a selected detail while keeping marked neighbours attached, including anything held. Bound body edits to 0.6 mm from the free outline. Use the seam smoother on closed outlines before triangulation and let the underside take more of the clearance correction. Relax sharp turns across shared edges on both skins. Compare opposite wall samples with the original and allow losses below 0.05 mm only for existing faces. Explain a branching outline at its shared vertex. Report any tunnels filled within the contact. Simple shallow contacts keep their analytic cap. The operation works on a copy and does not change existing plans. All sizes are NOT TESTED in print.

## Test results

### 2026-12-26 - Small gaps and limits of the fill

The raised rib regression failed before the change at a vertex 0.76 mm beyond the contact. It now checks the original coordinates from 0.6 mm out. The two winding strips have at least 300 edges over folds. Other checks cover attachments, inherited crossings, paint, volume and refusal without modifying the input.

Self-review only. The free-form fill uses triangle separation and sampled wall thickness. Strict crossings can miss coplanar contact. A narrow transition can show facets and small notches. The solver does not match folds across a patch. No UI, browser, slicer or physical verification. Independent review remains open.

On a second fold profile the old solver turned neighbouring faces by 55.27 and 53.68 degrees at gaps of 0.4 and 0.55 mm. Both cases now pass a 35 degree limit on originally smooth body neighbours in the long side bands. A branching outline is refused without mutation. In three local checks at 0.4 mm the ordinary call returned one shell with no new strict crossings. Inherited crossings remain. A crease at the edge of one fill and faceting underneath a detail are still visible. The synthetic angle bound is not a guarantee on arbitrary models.
