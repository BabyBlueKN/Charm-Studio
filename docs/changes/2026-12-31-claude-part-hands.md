## Changelog

### 2026-12-31 Part two hands

- **Two hands that have grown together can be parted.** In Pose press "Part two hands", click the hand that lies on top, look at the colors, and press "Part them". The hand on top stays as it is and gets a palm. The other arm gets its mirror image, and both arms are turned a little apart. After that both arms can be posed.
- The app finds both wrists and sorts the fingers by itself. A brush corrects a finger that has the wrong color, and "Keep the other hand" swaps the two.
- Pose offers this by itself when an arm is joined to the other one. All of it is one step to undo. [Design](docs/design/PART_HANDS.md)

## Test results

### 2026-12-31 Part two hands

`packages/mesh/test/partHands.test.ts` (8) on a made-up figure with clasped hands, whose single hands are known, and `apps/web/e2e/hands.spec.ts` (1) in the app. From four different clicks both wrists are found within 0.25 mm sideways and 1 mm along the arm, and less than 1 % of the skin goes to the wrong hand. The good hand's own skin stays within 0.1 mm, all of it is one closed shape, and the copy lies where a mirror shows it within 0.05 mm. A single arm is refused from every click. With a skirt behind the hands the arms go forward instead of into it.

On two private figures of 40 to 60 thousand triangles for the arms: the hands are found in 3 to 12 seconds and parted in 20 to 53 seconds on a very busy computer, the arms were turned by 20 degrees, and neither reaches into the dress. Judged by pictures from the front, the palm, both sides and below. No part of the hands is thinner than before; less than 1 % of them is thinner than 1 mm. No print was made.
