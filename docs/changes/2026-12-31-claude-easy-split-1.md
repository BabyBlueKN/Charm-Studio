## Changelog

### 2026-12-31 From a figure of several colors to finished print files

A walk through 3D Imagine with an invented doll of several colors, at 1440 by 900: open, Prepare, Split it for me, correct, Join, Print, save.

- **Not saved yet** in Print now has the way out beside it: the button "Position for me", as long as the parts were not laid that way already. It is away while support is painted, as nothing may turn a part then.
- **Your 3D models** are also listed in My designs and on the empty page of Print. Before, the status bar said "Kept on this computer" while My designs said "You have no designs yet". Opened from Print, a model stays in Print, also when it was open already. When the last model is deleted in My designs, it says so at once.
- **Colors that do not print** are named in Print ("Right eye, Left eye and 2 more have other colors too, which do not print.") with the button "Print all colors". Less than 15 % of a part is not mentioned.
- **Go over the parts** no longer asks about bits that cannot be given to another part by themselves. A click or a Fix that changes nothing says so.
- **Split** does not ask for what "Do it all for me" tried and left as it was a moment ago.
- **While a plan is cut** there is no message for every single part any more, only for what went wrong. Beside Stop stands that a large part can take minutes, and that Stop keeps the parts that are ready.
- **The cut strayed** names its part.
- The status bar counts the triangles of the model as it is now, not of the file that was opened.
- After "Go over the parts" all of the model is in view again.
- The height in the words of "Position for me" is rounded.

Not changed: how a plan keeps its parts. Skin that was painted anew shares its numbers with hundreds of other triangles all over the model, so small bits of it cannot be moved. That needs a change in the splitter.

## Test results

### 2026-12-31 From a figure of several colors to finished print files

- New tests in `planFixJob.test.ts`, `ready.test.ts`, `inkChoice.test.ts` and `print-position.spec.ts`; `model.test.ts` and `worker.alarms.test.ts` ask for the part in the words about a cut that strayed. 696 unit tests of these places green on this PC. Of the browser tests, 59 of 59 were green here before the three small mends of the review (support being painted, a model that is open already, the last model deleted), which have their own steps in `print-position.spec.ts`.
- By hand: the doll was opened, prepared, split into 13 parts, laid by "Position for me" and saved as two files, in Chrome at 1440 by 900. Nothing was sliced or printed.
