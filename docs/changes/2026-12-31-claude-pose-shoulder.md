## Changelog

### 2026-12-31 Pose: the whole arm turns at the shoulder, the whole leg at the hip

- **An arm is lifted at the shoulder now, no longer by a bend near the elbow.** Click the shoulder, or the chest right beside it, and the whole arm turns about a place inside the body; the skin of the chest and the armpit follows less and less. The same for a leg at the hip. A click further down still bends the elbow or the knee.
- **What hangs close by stays.** How far the skin follows is measured along the skin, so a skirt, hair or a hand beside it is not pulled along. A leg under a skirt bends from the hem on, and the skirt stays as it is.
- **Long hair gives way softly** when a head turns, instead of getting kinks. The app tries a joint before it takes it, so finding it takes longer on very detailed models.
- A click on a hand or a foot means the wrist or the ankle, not the fingertips or the toes. A click low on a head means the neck. [Design](docs/design/POSE_TOOL.md)

## Test results

### 2026-12-31 Pose at the shoulder and the hip

`packages/mesh/test/bendPose.test.ts` (32) on the figures made up for it, 100 mm tall. The arm lifted at the shoulder by 30, 60 and 90 degrees brings the hand to a height of 44, 57 and 71 mm (before: 40, 50 and 58). The volume changes by 0.05, 0.14 and 0.48 %; the narrowest place of the joint keeps 97 % or more of its area up to 60 degrees and 94 % at 90; no surface goes through another; 7 of the triangles fold at 90 degrees (before: 20). A leg goes forward at the hip by 30 and 60 degrees; the narrowest place keeps 96 and 87 %, 22 and 38 triangles fold (before, with a bend lower down: 3 and 16), and the top of the other leg moves by up to 1.2 mm at 60 degrees. What is not part of the joint stays to the last bit. Ten deliberate faults were each found by at least one test.

On seven detailed models of 0.4 to 1.1 million triangles the joint is found in 1 to 4 seconds, in 7 to 8 seconds for a head and a braid on the largest, on a busy computer. No print was made for this change.
