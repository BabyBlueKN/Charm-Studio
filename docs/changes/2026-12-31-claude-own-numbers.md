## Changelog
### 2026-12-31 After Prepare every small bit can go to another part
- A part of a plan is kept by the numbers of its triangles. Triangles that Prepare painted anew or made new had the number of the one whose color they show, and hundreds of them, all over a figure, had the same one: all went to one part, so crumbs of one sleeve lay on the other, and neither a click, the brush nor Fix could move them. Now each gets a number of its own: another triangle of the file with the same color (`packages/mesh/src/ownNumbers.ts`). Where the file has too few, neighbors share one.
- Colors stay as they were, and so do the shape and what Prepare says. What a plan proposes is found as before.
- Prepare can be pressed twice, Fix colors and then Simplify. The second press starts from the numbers that the triangles had before the first gave them their own, so a plan still finds where each color comes from. A place that was protected between the two keeps the number it has (`numbersBack`).
- A kept split from before opens as it was: its Prepare step has no word of the new numbers and is made again without them. A figure that was never prepared has nothing of this at all.

## Test results

### 2026-12-31 After Prepare every small bit can go to another part

- An invented doll of several colors, prepared, split into 13 parts and gone over, before and after this change, on the same computer. Of 90,858 triangles, 60,936 were made by Prepare.
- Before: up to 811 triangles shared one number, 10,087 numbers in all were shared, and of eight places that the app asked about six could not be moved at all.
- After: at most 31 triangles share a number, 1,245 numbers are shared, and all of the five places that are left can be moved. The plan has the same 12 parts to take off, with the same names.
- `ownNumbers.test.ts`: 11 of 11 green. New: 300,000 triangles that want a number, all in one flat color, which failed with "Maximum call stack size exceeded" before; and two presses of Prepare on a ball with a jagged color line, where the skin lies just as with the old numbers. With what the first press lent forgotten, 13 and 14 triangles at the cut lay otherwise.
- `readyTwice.test.ts`: 2 of 2 green, the two presses through the app's own worker. With a place of 8 triangles protected between them, that place is exact, and 4 of 11,594 triangles beside it ask another triangle of the same color.
