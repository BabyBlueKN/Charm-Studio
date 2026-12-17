## Changelog

### 3D Splitter: make a part whole again

- “Make it whole again” fills the places where a part was cut, such as the marks of fingers on an apple that was held. The new surface carries on the shape around it, and the colour flows in from around it.
- A strip beside each cut is made new too, so that no line stays. You choose how wide.
- “Make room in the other parts” takes out of them what the part gained, so that both still fit together. Off, the other parts stay as they are.
- Where carrying on the surface would run into the part itself, it says so and changes nothing. It can be undone, and is kept with the model.

## Test results

### Make a part whole again (2026-12-17, Windows, Chrome)

- Unit tests (`repair.test.ts`, 7): a bite out of a ball, no edge between old and new skin (under 8 degrees), a straight cut, a model of few large triangles, colours, room in the other part, nothing to do. `recipe.test.ts`: one more.
- `model-split.spec.ts`: 2 new tests (light 1440 px, dark 1024 px): made whole alone and with room, names kept, undo, opened again with the same volumes. No WCAG A/AA violations.
- One private object held in the hands of a figure, 1.5 cm³: made whole in 1.0 s with a strip of 2.5 mm, no line to be seen in pictures from four sides. Room in the figure: 4.9 s, in one piece as before.
- Not done: nothing was sliced or printed, and whether a whole object can be put into the hands that held it is not checked.
