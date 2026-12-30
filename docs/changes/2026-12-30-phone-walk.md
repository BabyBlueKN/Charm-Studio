## Changelog

### A 3D file opens from the phone page

- "Open a 3D model" in the menu of the phone page, and "Open a file" under Designs, open a GLB, OBJ, STL, 3MF or STEP file in the computer layout, which a phone shows too. Before, the page said that 3D models open on a computer. A message says how to get back to the cookies.
- A design the phone page cannot change has a button to the computer layout.
- Narrow window: what the app is doing, with its Stop or Cancel, lies over the view cube, and the AI button no longer lies over the tools under the model or over that line.
- After a cut the model keeps enough height for the view cube and the row with "See through" under it, however long the list of parts is.
- The AI button over a model lies on no tool in a narrow window, and at no width on the message with its Cancel.
- "Kept on this phone" on a phone.
- A dot that one finger drags goes back exactly when a second finger lands to turn the view, and leaves no step to undo.

## Test results

### A 3D file opens from the phone page

`e2e/phone-3d.spec.ts` goes the whole way with a finger at 390 px: opened from the menu, split, filaments, plates, saved as 3MF, back to the cookies; at each step nothing lies over the tools. A file of another kind is refused in words. `e2e/phone.spec.ts` (designs and shapes from Files) goes by the new button. `e2e/fingers-3d.spec.ts`: a dragged dot and a second finger (red without the change). `e2e/six-views.spec.ts`: the AI button lies on nothing from 768 to 1440 px, with and without a message (red before at 1024 x 768 with one, and at 819 x 614 without).
