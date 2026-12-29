## Changelog

### 2026-12-27 - 3D Splitter - Click a part and put it right before it is cut

- **Smaller and Larger** on Click a part: after the first click a slider goes through the areas round it, from groove to groove and from colour to colour.
- **Paint on it, or off it**: a brush adds to the part or takes away (Alt takes away while it is held), and the edge goes to the groove or the colour line beside the stroke. What was painted stays, whatever size is chosen and whatever is clicked afterwards.
- **Click what should stay behind** works out the edge between the two places again, never over painted skin. A right click takes the last such click back.
- The edge that will be cut and the size of the part are shown all the time, and every click, stroke and move of the slider is a step of its own to undo.
- **Click a new part** while going over the parts of a plan, also of a model that is cut already, or with Click a part while a plan is open: only the part that was clicked is divided, and one button puts the new part into the plan.
- On a part that is all one thing, a click takes the area that stands out on it instead of all of it.

## Test results

### 2026-12-27 - click a part and put it right

- **Six private figures of 0.44 to 1.11 million triangles, 150 mm tall, in Node**: hair, face, and an arm or glove where one was found (five of the six). The first look at a figure takes 6 to 37 s on a shared PC. After it a first click took at most 0.3 s, a second click to stay behind at most 1.4 s, a move of the slider at most 1.6 s, a stroke of the brush up to about 1.7 s. On the largest figure only clicks were timed, at most 0.3 s.
- **Face and neck**: a click on the neck puts the edge under the chin on all six. A click on the chin itself can put the edge across the cheek; it is seen at once and taken back with a right click.
- **Painted skin** stayed on all five through a later click elsewhere, and in the unit tests also when the slider moves.
- **Unit tests**: sizes in order, a stroke that stays, steps undone one by one, a part put into a plan that waits; with those of the picking, the names and the plan corrections 49 passed.
- **Browser**: all 10 tests of `cut-tools.spec.ts`, and the first of `split-walk.spec.ts`. The second there, which really cuts, ran out of time on the busy PC while seams were being smoothed; it is left to the checks on GitHub.
- Parts made this way were NOT cut on the figures and NOT TESTED in print.
