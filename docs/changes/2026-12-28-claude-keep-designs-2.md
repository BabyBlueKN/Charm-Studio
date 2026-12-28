## Changelog

### Undo takes back a whole split, and designs are kept more safely
- A split made from a plan is one step: one Undo takes all of it back, one Redo makes it again, also after the model is opened again. Before, Undo took back one cut at a time, and half a split could be stored. Splits kept before this change still go back one cut at a time once they are opened again.
- When you undo a cut while it is still being saved and close at once, the browser asks first.
- Clean colours switched off before the first cut stays off for that model.
- The folder on the computer can no longer hold up the app: a question that gets no answer for 10 seconds ends, and is tried again later. Large designs on a slow connection still have their time.
- A design that comes late from the folder no longer replaces a newer one.
- A copied browser tab that you only looked at no longer brings back a design that was deleted since.

## Test results

### Undo takes back a whole split, and designs are kept more safely (2026-12-28)
- Six faults an independent review had found: a test for each failed before the change and passes with it.
- Types and lint clean. Browser tests of the shared model, the folder, the lists, My designs, the parts of a plan, the quick preview, magnets and colours 39/39.
- Random orders of steps over two devices: two of the further orders tried (5009 and 5116) fail, and fail the same way without this change. One leaves an extra copy in My designs. In the other a change is lost: the storage of the browser is full, a start of the app is broken off, and then the same design is opened from My designs and changed. Not corrected here.
- Not tried: a phone on a slow connection, and a real figure.
