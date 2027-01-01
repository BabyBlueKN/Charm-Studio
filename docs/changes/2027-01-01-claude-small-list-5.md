## Changelog

### 2027-01-01 Small fixes for cuts

- "Fit my printer": the cut search leaves at least 6 mm on a divided axis that needs it. The page still counts just the rails.
- A plan reports each fill warning once for the cuts it keeps. A failed flat cut no longer appears as a finished cut. Empty faces and lost holes from one cut share one warning.

## Test results

### 2027-01-01 Cut checks and open edge fault

Local self-review against 395668ba8. Items 1 to 3 had edits in place at the start. One test worker. No test limits changed.

1. The baseline chose one cut for a 490 mm bar, with no room left for a sliver beside a rail. The regression failed there. A second mend, room for the rails where a sliver is joined, was taken out again: older kept steps came out with other pieces. No full range of shapes or physical prints checked.
2. The old median failed the noisy sample at 1.26. The fastest thread CPU times from three runs per path passed the sample and the three-color cut. Running the smooth cut twice each turn failed at 2.351 against 1.25. The extra work was temporary. No long series under load.
3. The cut waits up to 500 ms for the old preview after the geometry is ready. A change of parts cancels that worker. The old test also waited for the next preview and layout. Delaying only the new preview by 4.1 seconds tripped the old four-second guard. With a rejected preview, the old helper also failed a new check that the replacement was still pending. The original rejection failure alone was not reproduced. Both revised tests passed with the delay and checked the replacement afterward. No real browser load test.
4. Read-only probes used three closed prisms with crossing walls. For (a,b,h) of (2,2,2), (6,4,2) and (8,2,10) mm, scale the following XY points by a and b respectively. Use (0,0), (2,2), (1+a,2), (1-a,0), (1-a,-1). Connect the rings at 0 and h. Fan each cap from point zero. Split each wall from the lower start to the upper end. The first and third wall diagonals meet exactly halfway up. Moving the third point on both rings by 0.01 mm in X exposed three pairs per prism.

   Measured on all three, crossingDepth returned zero for every pair and crossings returned none. checkMesh said ready with no issues. throughItself was false and metBeside returned no points. checkCut found zero crossings with the first six faces marked new. It failed the separate skin check because those original faces were marked as cuts. The brush check crossesNow caught all three with its second pass. As a control, two boxes offset by half their size on every axis also gave zero pairs, but checkMesh caught overlapping shells.

   The tree query also returned zero pairs. passesThrough returned false and mendThrough returned null for each prism.

   Caller review from the measured empty results, without running each editing tool end to end:

   - bendPose and textOnSolid get no positive depth. joinShapes and textOn find no new pair and cannot identify the missed pair in the old surface either.
   - enhance, lighten, smoothSeam and slit get no crossing to undo or repair. Other checks such as duplicate points still apply. through has no pair to mend. Neither through nor lighten gets a location from crossingAt.
   - freeJob.worse returns false for this ready single shell with one expected piece. The brush in crossedNow is the exception above.

   Proposed fix only. Keep the fast strict test. For exact edge hits between unrelated triangles, inspect the incident faces on both sides. Count a passage only if the surfaces switch sides. Exclude tangency, shared borders and coplanar contact. Measure depth across the adjacent faces so the zero distance to the diagonal does not erase it. Check both pair and tree paths and test the brush separately. After 500 warmups, 1,000 scans of 16 triangles took 37.4, 21.6 and 26.1 ms. Expect one linear pass for edge neighbors and local work per ambiguous pair. Added runtime is unmeasured. Estimate two to four engineering days including contact tests and large mesh timing.
5. Before the fixes, two fill warnings repeated, a failed flat cut appeared as both made and skipped, and two empty faces plus lost holes gave three notices. All three regressions failed. All 78 split model and shared hole tests passed afterward. No visual check or independent review.

Changed TypeScript files passed lint. The full typecheck reported five possible undefined values in an unrelated ignored test. The same compiler settings with only that test excluded gave zero diagnostics. The full test suite was not run.
