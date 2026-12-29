## Changelog

### 2026-12-29 Free an arm or a braid, and move it with a soft edge

- "Free what touches" now also opens a gap where a thing cannot be lifted off: a hand on a hip, or a braid that lies along the whole back. The part keeps its shape and its thickness. The gap is taken out of what it lies on, between two closed surfaces (`slit.ts` in `packages/mesh`). Lifting is still tried first, so what came free before comes out as before. A saved step keeps the way it was done, and steps saved before today are made again as they were.
- The gap ends bluntly where the two stay joined. It opens the seam that is seen, and leaves all other seen skin where it was. New skin takes the color of its own side.
- When little of the figure is left beside the gap, the panel says how much, in mm.
- New in Prepare: "Move a part". Click an arm or a braid, or brush over any place, press "Move it", and drag it on the model. Three sliders give exact numbers. "Soft edge" says over which length it bends. All beside it stays to the last bit, and triangles and colors stay as they are (`softMove.ts`). Undo goes back one drag or slider at a time, and "Keep it" makes one step of it. What would run through the model, or change a protected place, is refused. It works with the mouse, a finger and the keyboard.
- The sizes are in `slitDefaults` and `splitterDefaults.shift`. They were chosen on made-up figures and looked at on screen. NOT TESTED in print.

## Test results

### 2026-12-29 Free an arm or a braid

- `slit.test.ts` (10): an arm with its hand on the hip and a braid sunk into a back, at 0.3, 0.4 and 0.8 mm, and a flat braid 18 mm wide. One closed surface, no triangles through each other deeper than 0.001 mm, at least 97% of the gap asked for, old skin gone only within 3.5 mm of the crease, new skin in the color of its own side.
- The wide braid was added after a painted figure was refused. The gap followed the hidden contact only 6 mm in from the crease, so a contact wider than 12 mm stayed joined in its middle. Without the fix the test fails with the same message.
- `softMove.test.ts` (6): all beside the area stays to the last bit, and a move on a million triangles takes under a second. `shift.test.ts` and `shiftDesk.test.ts` (10), and the new cases in `free.test.ts`, passed.
- `shift.spec.ts` (3, Chrome): click, brush with a finger, drag, sliders, Undo, Before and After, Keep, reload, both themes, 768 to 1440 px, axe.
- Tried on two painted figures of 740,000 and 830,000 triangles: the arms of both and the hair of one came free, with no more triangles through each other than before, in 81 to 176 seconds. At one hidden place 0.05 mm of the figure was left, at another 0.1 mm. The panel warns of that.
- No slicing and no print. Independent review pending.
