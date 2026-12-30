## Changelog

### 2026-12-29 One final check of a cut

The splitter measures the kept parts after a cut and shows up to three issues in the parts list, worst first. Show me uses the existing check markers. These notices never reject a cut, and the check changes no cut. When the check itself fails, the finished cut stays and there is no report.

A notice means that something can be seen on the parts:

- **The seam strayed.** The seam is held against the line that was cut on purpose: the evened line of a part or a color; for an eye, all that is seen of it from in front with its rim and lashes; for a mouth under a lip, what is seen of it along the way it comes out. It is told where it lies more than 0.4 mm off for 3 mm in one stretch, or where less than 95 % of it lies within 0.7 mm. The one farthest place alone is no notice.
- **Skin on the wrong part.** From 4 mm² that show, reaching more than 0.3 mm over the line. Skin hidden behind a lip is not counted. The seat with an angled back no longer says that its hidden skin stayed on the other part.
- **Missing skin** from 4 mm² that show, where it is a hole. A line of skin less than 0.3 mm wide that is gone along the seam is not counted.
- **Loose slivers** up to 1 mm³. One under 0.02 mm³, a millimeter of the finest printed line, is left out.

How a cut had to be made, such as a wider plug or an angled back, is kept in the report and is not shown: nobody can act on it.

The check samples both new rims at intervals up to 0.1 mm and weights the 95th percentile by length. An earlier rim is excluded. A drawn line uses a local tangent estimate of the fraction of skin across it, which is less reliable at folds. A plane uses its signed distance and a divide uses the view along the cut. Paint-only touch-ups have no physical seam, so their distance fields are empty. The separate print check still looks for attached thin edges.

## Test results

### 2026-12-29 One final check of a cut

- On two made-up dolls, a head with an open mouth and a foot with three claws, 14 parts were taken off with the usual settings and the same cuts were read with the rules before and after. Before, 10 of them gave a notice; after, none.
- What such good parts have now, at most: 0.53 mm at the 95 % share (0.7 is told) and 2.5 mm of seam in one stretch over 0.4 mm (3 is told), both at the arms of one doll. That margin is small.
- Told, in tests: a seam 0.5 mm off over 4 mm; the line of a sleeve moved 0.6 mm aside for a few millimeters; 6 mm² on the wrong part; a hole of 14 mm² in the skin; a loose piece of 0.5 mm³.
- The short online run at 054847dc1 passed on all four machines: lint, types, build, the unit tests the change can reach (111 and 273 on two of the machines) and its browser tests. The pure check took 392 ms there on a synthetic sheet of 600,000 triangles.
- The cuts of the mouth, the strip and the eye kept with cleanup 4, 6 and 11 still have the same signatures.
- Self-review only. Open: real figures, and how the notices look in a browser.
