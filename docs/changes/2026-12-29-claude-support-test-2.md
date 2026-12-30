## Changelog

### The support test has new samples

- "Test which support comes off" prints nine small numbered samples now, all on one plate: three strands of hair, held in five ways, and a flat ceiling of 20 mm, held in four.
- **Strands:** 1 Bambu Studio's support, 2 our thin ribs with points, 3 a wavy wall with four small teeth, 4 the wavy wall with one empty layer and nothing that holds, 5 the wavy wall right up to the part.
- **Flat ceiling:** 6 three ribs 5 mm apart with thick slow lines across them, 7 nothing below but thick slow lines, 8 nothing below and the usual lines, 9 a closed, ironed lid.
- Where nothing stands below a sample, only "Smooth" is asked. Under the table the best sample of each shape is named, never one that moved.
- What the wavy walls and the lid did says nothing about our thin ribs: beside those the app still goes by samples 1 and 2 only.
- Nothing becomes the usual way before the piece was printed and rated.
- Ratings of the test piece of before are not shown or used as ratings of the new samples. A rating counts only for the sample whose shape and way it was given for; the numbers 1 to 7 stand for other samples now. The old ratings stay kept, unused, and a new rating takes the place of none of them.
- Of samples that are equally good, the smoothest is named first. Where nothing stands below a sample, "easy" counts as a full 5 by itself, so rough open lines stood before a smooth lid that was a little harder to take off.

### Support of our own: four kinds, ready and switched off

- A second, larger test plate compares four kinds of support of our own below flat, round and hair-like undersides: a closed ironed lid, a thin lid on thin walls, a wavy wall with teeth, and a wavy wall with a gap. The four are in the code now (`below.ts`), with their numbers in `belowDefaults`.
- None is switched on. `belowDefaults.kind` stays empty until that plate is printed and rated; the Print page goes on with the thin ribs as before.
- Three rules came out of the sliced layers of that plate, and all four kinds follow them:
  - Room: one empty layer upward and 0.25 mm sideways. With room upward alone, the steps of support and part came within 0.14 mm of each other below a sloping skin.
  - Teeth: a tooth is a stretch of the wall itself, 1.4 mm long and two lines wide from the foot up. Bambu Studio left out blocks of 0.8 by 0.6 mm, and most teeth one line wide below a round skin.
  - No needles: a lid is nowhere narrower than 1.4 mm and nowhere stands up more than 1.5 mm higher than a round piece that wide could.
- The small test piece of the app follows the first two rules too: the wavy walls of samples 3 and 4 keep their room sideways, and the four teeth of sample 3 are two lines wide from the foot up.
- New: the sliced layers can be read against the drawing of a support (`belowRead.ts`). It counts the empty layers between support and part, says where the two came out joined, where a wall ends lower than drawn, and what begins on nothing. Not shown on the Print page yet.
- New: every piece of a support has to stand by itself while it is printed (`belowStand.ts`), by the same bar as a part: its height against the narrow width of its foot, through the middle of its weight. In the first drawings on three real parts, lone posts of a lid stood at up to 14.8 and a long wall at 3.4; a part came off a real plate at 3.0. A piece at 2.5 or more is tied to the nearest wall by a strip two lines wide from the plate up, no higher than the piece. A post of the lid with no wall near is left out. A wall with no wall near gets a flat foot under the middle of its weight. Afterwards the worst piece stood at 2.4. Not switched on, like the kinds.
- A tie or a foot never goes up into the part: both stay below the room the part leaves (`room`, from `ceiling` of `below.ts`), and a wall that could only be reached through the part is not taken; the next one is, or the post is left out.

## Test results

### 2026-12-29, support test with nine samples

- `letGoPiece.test.ts`: each sample is one body; what stands below is one body too, never goes into the sample, touches it at exactly four teeth, on all three strands, and ends one whole layer of 0.12 mm below it elsewhere. `letGo.test.ts`: other ways do not count for the ribs, the best of each shape.
- `samplePart.test.ts`, A1 and X2D: in the written file flow 1.5 and 10 mm/s stand at samples 6 and 7 alone, ironing at 9, support of the slicer at 1 alone.
- Sliced in Bambu Studio 2.9 as the app writes it, A1 with a 0.4 mm nozzle, Matte PLA: 44 min 41 s and 7.7 g, which is inside the limit of 45 minutes and 10 g. The layers at 0.2, 2, 3.68, 3.92, 4.04, 4.16, 4.28 and 5 mm were looked at: each sample is made as meant. One warning stays on purpose, "Sample 4 has floating cantilever", as its strands rest on one empty layer only.
- Measured there: Bambu Studio does not see a wall of exactly one line (0.42 mm) when it looks for parts that float, and then warns about what stands on it. At 0.48 mm the warning is gone.
- Not printed when this was written. Which sample comes off and leaves a smooth face only the print can tell.
- These figures are from before the walls of samples 3 and 4 were changed (see below). The changed piece is not sliced again yet.

### 2026-12-29, first print of the support test

- One print, one owner's rating, Matte PLA on the A1, the four flat samples only; the strands are not rated yet.
- Cleanest underside: 9, the closed ironed lid with one empty layer. Even lines with small dots. It was a little harder to take off, but not bad.
- Second: 6, three ribs with thick slow lines. Even lines, with a pale mark over each rib.
- 7 and 8, nothing below: both sagged and left open gaps between the lines. The thick slow lines of 7 did not help over 20 mm.
- Written beside the starting values in `letGoDefaults`. No value was changed: one print is too little for that.

### 2026-12-29, four kinds of support and the reading of sliced layers

- `below.test.ts`, made-up undersides: one empty layer below a flat face; below a skin that rises at 20 degrees the room is kept from the lower neighbour too; beside a wall of the part the support stays low; nothing where no part is near. A lid stands below what needs it and 0.8 mm round it, is a closed body whose volume is its area times its height, has no needle in a slot 0.6 mm wide, and is left out where it would be too narrow, too small or too low. A thin lid stays only within 3 mm of a wall that reaches up into it.
- `belowRead.test.ts`, made-up layers of a ceiling between two legs: one empty layer over a lid is counted as one, a lid drawn a layer lower as two; a lid printed a layer too high is found as joined, but not where joining was meant; a stretch of 2 mm of a thin wall that lacks its three top layers is found, with its place; of two loose bits the one over a lid counts as over our support, the other as over nothing; lines of the slicer's own support are counted and not taken for ours.
- `letGoPiece.test.ts`: the wavy wall keeps 0.16 mm upward and 0.25 mm sideways everywhere; lifted by half the gap, only the four teeth are in the sample, in turn on all three strands, each as long as a tooth.
- `letGo.test.ts`: with the ratings of all seven samples of the piece of before in the store, written as they were then, no row of the new piece is filled in, nothing is called best, and the old sample that came loose says nothing about the thin ribs; the new sample 3 rated once reads back as exactly that; its code differs from every old one, and the old ones still read as the piece of before. Four samples of one shape, two of them equal: the smoother is named first, in either order.
- Not printed. The rules come from slices of the second plate (24 samples, A1, 0.4 mm nozzle, 0.12 mm layers), which is sliced and neither printed nor rated yet.

### 2026-12-29, every piece of a support stands by itself

- `belowStand.test.ts`, made-up shapes: an upright block has its height by its width; a lone post of a lid with no wall near is left out; the same post near a wall is tied to it, by a strip two lines wide that is no higher than the post; a wall 1 mm high is no place for a tie; a straight wall of one line would fall and gets a foot, the same line in waves stands; two posts that join only at 5 mm count each by itself until then; a wall whose thin lid carries its weight out over the edge gets a foot under that weight, joined to it; what begins in the air is no piece on the plate.
- On three real parts, privately, in all four kinds: the worst piece stood at 2.3 to 2.4 afterwards (before: 14.8, 3.4, 4.1, 4.1), with 11 ties in the kind with a lid and 1 to 3 ties and one foot in the others. Read back from the sliced lines on a coarser grid: 0.3 to 1.9, and 2.8 for one small wall.
- `belowStand.test.ts`, with the underside of a part given: where it comes down to 3 mm between post and wall, the tie is 3 mm high there and as high as the post beside it, and the two still stand as one piece; where it comes down to the plate, that wall is not taken, a second wall on the free side is, and with no other wall the post is left out and nothing is drawn; a foot leaves out the cells where the part is lower than the foot is high.
- Not printed.

