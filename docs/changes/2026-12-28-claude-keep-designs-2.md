## Changelog

### Undo takes back a whole split, and designs are kept more safely
- A split made from a plan is one step: one Undo takes all of it back, one Redo makes it again, also after the model is opened again. Before, Undo took back one cut at a time, and half a split could be stored. When only a part of the plan can be made again, that part is one step too, and Redo brings back the cuts that wait. Splits kept before this change still go back one cut at a time once they are opened again.
- When you undo a cut while it is still being saved and close at once, the browser asks first.
- Clean colours switched off before the first cut stays off for that model.
- The folder on the computer can no longer hold up the app: a question ends when nothing goes or comes for 10 seconds, and is tried again later. A large design on a slow connection goes on as long as it moves.
- A design that comes late from the folder no longer replaces a newer one, and a design deleted while it was on its way stays deleted.
- When the storage of the browser is full, a change that did not fit is offered the next time the app opens, also when another tab was on screen. Before, it could be lost without a word.
- A copied browser tab that you only looked at no longer brings back a design that was deleted since.

## Test results

### Undo takes back a whole split, and designs are kept more safely (2026-12-28)
- Faults that two independent reviews had found, and one that random orders of steps had found (a change lost with a full storage): a test for each failed before its correction and passes with it.
- Types and lint clean. Unit tests of the storage, the folder, the lists and the 3D Splitter's steps pass.
- Browser tests on the development server 28/28: the shared model, closing and opening again, My designs, the parts of a plan, the quick preview. Browser tests on the built app 11/11: the folder and the lists, with one new one that sends a large design over a slowed connection.
- Random orders of steps over two devices: 240 further orders pass (5000 to 5239), among them the two that had failed before (5009 and 5116). For 5009 the app was right and the test had not counted what the app said.
- Not tried: a real phone on a slow connection, and a real figure.
