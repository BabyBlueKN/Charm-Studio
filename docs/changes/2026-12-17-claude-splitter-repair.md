## Changelog

### 3D Splitter: make a part whole again

- “Make it whole again” fills the places where a part was cut, such as the marks of fingers on an apple that was held. The new surface carries on the shape around it, and the colour flows in from around it.
- It shows the places in red, and you choose which to fill, in the list or in the picture. What the part stands on stays flat unless you choose it.
- A strip beside each cut is made new too, so that no line stays. You choose how wide.
- “Make room in the other parts” takes out of them what the part gained, so that both still fit together. Off, the other parts stay as they are.
- Where carrying on the surface would run into the part itself, go far from it, or make the part smaller, it says so and changes nothing. It can be undone, and is kept with the model.

## Test results

### Make a part whole again (2026-12-17, Windows, Chrome)

- Unit tests (`repair.test.ts`, 11): a bite out of a ball, no edge between old and new skin (under 8 degrees), a straight cut, models of few large triangles, colours, room in the other part, bodies that would get lost, the floor of a part, a bead beside the cut, and 12 boxes with bites that must come to an end without spikes. `recipe.test.ts`: one more.
- `model-split.spec.ts`: 20 of 20, 2 of them new (light 1440 px, dark 1024 px): places, made whole alone and with room, names kept, undo, opened again with the same volumes. No WCAG A/AA violations.
- One private object held in the hands of a figure, 1.5 cm³: made whole in 1.5 s with a strip of 2.5 mm, no line to be seen in pictures from four sides. Room in the figure: 4.9 s, in one piece as before.
- An independent review found nine faults before this, among them a loop without end and spikes on models of few large triangles, and a flat base that was rounded off. All are corrected. After that 92 random shapes: 81 made whole, 11 refused in words, none with a spike; the slowest took 7.1 s.
- Not done: nothing was sliced or printed, and whether a whole object can be put into the hands that held it is not checked.
