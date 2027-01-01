## Changelog

### 2026-12-31 Part two hands

- **Two hands that have grown together can be parted.** In Pose press "Part two hands", click the hand that lies on top, look at the colors, and press "Part them". The hand on top stays as it is and gets a palm. The other arm gets its mirror image, and both arms are turned a little apart. After that both arms can be posed.
- The app finds both wrists and sorts the fingers by itself. A brush corrects a finger that has the wrong color, and "Keep the other hand" swaps the two.
- Pose offers this by itself when an arm is joined to the other one. All of it is one step to undo. [Design](docs/design/PART_HANDS.md)
- Gloves that are pieces of their own are turned where they lie against the arms. The app then says that their seam does not fit any more, in Pose and in the check before printing, until Undo.
- Small things far from the hands, such as a button, stay. Parts in a hidden group are left out, and the figure stands on the plate again afterwards.

## Test results

### 2026-12-31 Part two hands

`packages/mesh/test/partHands.test.ts` (8) on a made-up figure with clasped hands, whose single hands are known, and `apps/web/e2e/hands.spec.ts` (1) in the app. From four different clicks both wrists are found within 0.25 mm sideways and 1 mm along the arm, and less than 1 % of the skin goes to the wrong hand. The good hand's own skin stays within 0.1 mm, all of it is one closed shape, and the copy lies where a mirror shows it within 0.05 mm. A single arm is refused from every click. With a skirt of small triangles behind the hands the arms go forward instead of into it.

On two private figures of 40 to 60 thousand triangles for the arms, on a busy computer: the hands are found in 2 to 9 seconds and parted in 17 to 33 seconds. One opens its arms 20 degrees, half forward, and is free of the dress; the other opens them 15 degrees, its hands rest on the skirt (0.3 mm³ in it), and its gloves reach 4 and 2 mm³ into the upper arms, so that seam must be made again. Seven sets of weights gave the same turns. Judged by pictures from the front, the palm, both sides and below. Two hands apart are thinner than the clump they were: half of the skin has less than 1.9 and 2.1 mm behind it, before 2.2 and 3.9; less than 1 % has less than 1 mm. No print was made.
