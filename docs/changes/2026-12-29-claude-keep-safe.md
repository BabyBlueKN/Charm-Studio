## Changelog

### 2026-12-29 A split that is kept loses no work

- A 3D model that is closed, or makes way for another file, while its last change is still being written waits for that. When it cannot be kept, the app asks before it closes, and the model stays open with all its cuts. Before, it closed without a question, and the last cuts were gone when the browser had no room. The app waits ten seconds at most and then asks as well (`keepWaitMs`).
- A model whose file itself found no room, and that was cut meanwhile, is asked about too.
- A list of parts that was kept with a model and cannot be shown is no longer thrown away by the next change. It stays stored until there is a new list, and that is said. One that a newer version of the app made shows again in that version, as long as the model is as it was.
- The kind of connector chosen for all is there again after opening a model whose connectors were off.
- Deleting the open model from the list no longer asks about changes that could not be kept.

## Test results

### 2026-12-29 A split that is kept

- Eleven tests in a whole window without a browser (`keepSafe.test.ts`): closing while a write fails, while it goes through, while it never ends, with another file opened, also right after closing, and with the file itself not stored; a list of other steps and one that cannot be read; the connector for all. On the code before, closing asked nothing, opening another file left none of the two cuts, the list was gone and the choice was gone.
- `keep-safe.spec.ts` does the same by real clicks in the browser's own store: closing while a write waits and then fails, and closing and opening again.
