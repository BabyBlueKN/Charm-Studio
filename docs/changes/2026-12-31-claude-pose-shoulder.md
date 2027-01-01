## Changelog

### 2026-12-31 Pose: the whole arm turns at the shoulder

- **An arm is lifted at the shoulder now, no longer by a bend near the elbow.** Click the shoulder, or the chest right beside it, and the whole arm turns about a place inside the body. The skin of the shoulder is laid smoothly over the joint, and the side of the chest hardly moves. A click further down still bends the elbow.
- **An arm stops before the skin on top of the shoulder makes a notch**, at about the height of the shoulder and a little more, and the panel says so. With a stiffer joint, or turned about its own length, it stops sooner. The slider Turn never takes the lift away: the turn stops where the arm cannot go further, and pulled back, both sliders give the pose from before.
- **When a limb cannot move, Pose says what holds it and shows where:** "has grown to the yellow part beside it", with an orange ring round the place, or that it is joined to another arm or leg.
- **What hangs close by stays.** How far the skin follows is measured along the skin, so a skirt, hair or a hand beside it is not pulled along. A leg under a skirt bends from the hem on, and the skirt stays as it is.
- **Long hair gives way softly** when a head turns, instead of getting kinks. The app tries a joint before it takes it, so finding it takes longer on very detailed models.
- A click on a hand or a foot means the wrist or the ankle, not the fingertips or the toes. A click low on a head means the neck. [Design](docs/design/POSE_TOOL.md)

## Test results

### 2026-12-31 Pose at the shoulder

`packages/mesh/test/bendPose.test.ts` (38) and `apps/web/src/pose` (13) on the figures made up for it, 100 mm tall. Measured with triangles of 0.8 mm. The arm lifted at the shoulder by 30, 45, 60 and 75 degrees: the narrowest place of the joint keeps 100, 100, 99 and 97 % of its area, the volume changes by 0.20 to 0.25 %, no surface goes through another, and the side of the chest moves by 1.4, 2.1, 2.8 and 3.5 mm. Asked for 90 degrees, it stops at about 80. A leg goes forward at the hip by 30 to 75 degrees: the narrowest place keeps 99 % or more, and the other leg does not move. The picture while dragging and the exact shape differ by less than 0.01 mm, also softer, stiffer, with a painted part and after Undo. What is not part of the joint stays to the last bit. Eleven deliberate faults in the new parts were each found by at least one test.

On seven detailed models of 0.4 to 1.1 million triangles the joint is found in 1 to 4 seconds, in 7 to 12 seconds for a head and a braid on the largest, on a busy computer. No print was made for this change.
