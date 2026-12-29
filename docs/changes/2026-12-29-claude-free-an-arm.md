## Changelog

### 2026-12-29 Free an arm or a braid, and move it with a soft edge

- "Free what touches" now also opens a gap where a thing cannot be lifted off: a hand on a hip, or a braid that lies along the whole back. The part keeps its shape and its thickness. The gap is taken out of what it lies on, between two closed surfaces (`slit.ts` in `packages/mesh`). Lifting is still tried first, so what came free before comes out as before. A saved step keeps the way it was done, and steps saved before today are made again as they were.
- The gap ends bluntly where the two stay joined. It opens the seam that is seen, and leaves all other seen skin where it was. New skin takes the color of its own side.
- When little of the figure is left beside the gap, the panel says how much, in mm.
- New in Prepare: "Move a part". Click an arm or a braid, or brush over any place, press "Move it", and drag it on the model. Three sliders give exact numbers. "Soft edge" says over which length it bends. All beside it stays to the last bit, and triangles and colors stay as they are (`softMove.ts`). Undo goes back one drag or slider at a time, and "Keep it" makes one step of it. What would run through the model, or change a protected place, is refused. It works with the mouse, a finger and the keyboard.
- The sizes are in `slitDefaults` and `splitterDefaults.shift`. They were chosen on made-up figures and looked at on screen. NOT TESTED in print.

## Test results

### 2026-12-29 Free an arm or a braid

- Being run.
