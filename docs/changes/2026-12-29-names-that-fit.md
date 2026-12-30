## Changelog

### Names after a cut fit

In Click a part, "Or by name" told what something is by where it lies on the part alone. So on the upper half of a figure the rest of a leg was a "Left leg", an arm that stuck out alone a "Tail", and a sleeve the "Top of the head". After a cut a name now counts only when it also fits where that place was on the whole figure. What is not sure has its color and its place: "Orange, left". A small spot where an arm or a leg begins is no claw any more, on a whole figure either. The skin that two eyes lie in is the "Face", the end of a leg alone is a "foot", and earrings, two locks of hair or the holes that eyes came out of are no eyes. Which way it faces is told once from the whole figure, by its eyes, else by its shape, and is used for each of its parts: a body without eyes that does not look to the Front view keeps its left and its right.

### One name for one thing after a cut

The plan of Split it for me on a part that was cut calls a thing what Click a part calls it. Click a part looks the part over beside the plan, so the plan does not take longer.

### The six small view pictures follow the part

They are made again as soon as another part is worked on, or one is hidden or shown.

## Test results

### Names after a cut, and the small view pictures
- Made-up figures only (a bear, two dolls), cut across, from side to side and from front to back, in colors and in one color: legs, arms, tail, head, eyes and claws where they are, and none where they are not (`apps/web/src/split/pickNames.test.ts`). The older test there that asked for the wrong names "Head" and "Legs" on the lower and the upper half of a doll was changed to ask for the right ones.
- The bear turned by 90 and by 180 degrees and cut at the neck or above the legs: each name with left or right is on that side of the bear.
- A figure that is cut before anything looked it over, as one that is opened again, is looked over once for the way it faces: 5 to 41 s on six real figures of 444,000 to 1,109,000 triangles, on a busy computer, beside the model's worker. After Split it for me found its eyes, or after Click a part, that is known already. All six face front to within 2 degrees.
- The plan of the upper and the lower part of a made-up bear and doll, through the model worker's own code: whatever Click a part finds too has the same name there, and no name is used twice (`apps/web/src/split/planCutNames.test.ts`).
- Looked at on six real figures as well, whole and in 47 parts of them, by pictures from the front: no part of the body has a wrong name. The plan in the app took no longer than before on two of them.
- Not every limb is found on every part: an arm can be missing from the list, as before. A cut head has its face in the plan, but not its eyes, as before.
