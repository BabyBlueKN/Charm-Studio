## Changelog

### Names after a cut fit

In Click a part, "Or by name" told what something is by where it lies on the part alone. So on the upper half of a figure the rest of a leg was a "Left leg", an arm that stuck out alone a "Tail", and a sleeve the "Top of the head". After a cut a name now counts only when it also fits where that place was on the whole figure. What is not sure has its color and its place: "Orange, left". A small spot where an arm or a leg begins is no claw any more, on a whole figure either.

### The six small view pictures follow the part

They are made again as soon as another part is worked on, or one is hidden or shown.

## Test results

### Names after a cut, and the small view pictures
- Made-up figures only (a bear, two dolls), cut across, from side to side and from front to back, in colors and in one color: legs, arms, tail, head, eyes and claws where they are, and none where they are not (`apps/web/src/split/pickNames.test.ts`). The older test there that asked for the wrong names "Head" and "Legs" on the lower and the upper half of a doll was changed to ask for the right ones.
- Not every limb is found on every part: an arm can be missing from the list, as before. The names in the plan of Split it for me are not changed.
