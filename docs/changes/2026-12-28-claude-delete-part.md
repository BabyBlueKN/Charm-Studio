## Changelog

### Splitter: a part you do not want can be deleted

- A bin beside each part takes it away for good: hair that is in the way of printing, for example, cut off first and then deleted. It is not shown, saved, printed or handed to the 3D Editor any more. All other parts stay as they are, with their names and colours.
- Undo brings it back. It is a step like a cut, so it stays deleted when the model is opened again.
- The last part cannot be deleted. Hide stays what it was: a hidden part is still saved.

## Test results

### 2026-12-28, deleting a part

- `shared-model.spec.ts`, new test in Chrome, passed: a made-up figure cut in three, the middle part deleted, brought back with Undo, deleted again with Redo; two parts in the 3D Editor and no question on the way back; still two after a reload; then all but one deleted, which can be cut on.
- `recipe.test.ts`: 45 passed, with a new test that a deleted part is read back and a damaged step is refused. Types and style clean.
- Not tried on a large figure of several hundred thousand triangles.
