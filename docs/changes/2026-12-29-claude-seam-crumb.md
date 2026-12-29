## Changelog

### 2026-12-29 - Moving a seam: a crumb beside the cut, and clearer words

- A cut by hand that also takes off a tiny crumb: when its seam is moved, the crumb is joined again with both parts first. A crumb you named or locked stays as it is.
- After a seam is moved, "Cut again with it" names only parts that were cut before. One that comes off for the first time is told as that.

## Test results

### 2026-12-29 - Moving a seam: a crumb beside the cut, and clearer words

- `seamAfter.test.ts`: a level cut takes the tip off one knob and 0.0003 mm3 off another; the seam is moved, nothing is held back from the joining and the volumes add up. With the crumb named, it keeps its name and its volume. There the app cuts along the line instead of bending the flat cut, so that joint gets its usual play.
- `seamMove.test.ts`: the words after a move.
- Not tested in print.
