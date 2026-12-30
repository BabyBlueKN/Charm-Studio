## Changelog

### Undo, Redo and closing no longer lose work in the Splitter

- A cut that comes out a little otherwise when a design is opened again holds back the cuts after it. Undo threw those away, and Redo did not bring them back. Now they go and come back with the cut.
- A plan that was just put right waits 0.8 seconds before it is kept. Closing the window in that time lost the change without a word. The browser now asks first, and closing the model, or opening another one, keeps the change.
- A kept split that is made again after opening the design has the paint it was kept with, not that of the split in view.
- Undo after taking one piece from a kept split gives back the split from before. It took back the last change made in Edit, and with it the whole split.
- Stopping "Make it ready" or "Make it lighter" at the last moment leaves what Redo had.

## Test results

### Work that Undo and closing must keep

Each fault was shown by a test before its repair. `split/undoSafe.test.ts` (4 tests), `split/ready.test.ts` ("stopped just as it is ready") and `state/oneUndo.test.ts` ("one piece taken from a kept split") all failed on the code before and pass now. The parts of the worker are compared by a sum over all their points, not only by their names. New in the browser: `split-walk.spec.ts` gives a name in the plan and closes the window at once.
