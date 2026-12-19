## Changelog

### 3D Splitter: cut deeper behind an object

- “Cut deeper”, a slider when an object is chosen: the object takes a straight block of the inside along that slides into a hole in the rest, so that it needs no pegs. Around the block there is the gap that is set for pegs. At 0 nothing changes.
- When the cut would come out of the model somewhere else, it says how deep it can go there. When something lies in front of the object, such as a lip, it says that it may not slide straight out.

### 3D Splitter: lines between the parts

- Moved apart, a dashed line leads from each part to the place it came from.

## Test results

### Cut deeper, and lines between the parts (2026-12-17, Windows, Chrome)

- `object.test.ts`: two more. The block ends flat at its depth, nothing is lost but the gap, the object does not run into the rest in its place or on the way out, the two still count as one joint, too deep is refused with the depth that is possible, and two blocks that would meet are refused. `recipe.test.ts`: the new step.
- 68 random bodies with blocks of 1 to 25 mm and gaps up to 0.4 mm: 64 cut, 4 refused in words, every part sound, none running into the rest on the way out; the slowest took 9 s.
- One private figure of about 350 cm³: both eyes 5 mm deeper in 17 s (10 s without), the mouth in 22 s with the remark about the lip. An arm, a hair bow and a held object are refused: they are joined in several directions, so there is no straight way in.
- `model-split.spec.ts`: 20 of 20 (light 1440 px, dark 1024 px), with the slider, the refusal and the lines.
- Not done: nothing was sliced or printed, so whether the gap is right is not known.
