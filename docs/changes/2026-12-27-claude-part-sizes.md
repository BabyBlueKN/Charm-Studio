## Changelog

### 2026-12-27: The size of every part

- The list of parts, the plan before anything is cut and "Go over the parts" say how wide, deep and high each part is, with one decimal, as it stands in the figure and in the unit that is set. In a plan it is the size of the skin that shows, so it says "about", and it follows each correction.
- Choosing a part, or pointing at one in the plan, draws a box round it with its three measures.
- A part that fits the chosen printer on no side says "Too large" there. A straight cut in a plan has no size yet. Once the parts are cut, a pin or a taper that stands out of one counts, in the list, the box and on the sheet.
- The assembly sheet writes the size of a part the same way (`partSize.ts`).

## Test results

### 2026-12-27: The size of every part (branch claude/joints-from-part)

- Unit tests `partSize`, `sheet`, `dots`: 53 passed. Typecheck and lint clean. The browser test (`split-walk.spec.ts`) checks the sizes too and waits for a free place.
