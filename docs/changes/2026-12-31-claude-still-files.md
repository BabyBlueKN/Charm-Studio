## Changelog

### Opening a design
- If a project file cannot be read, the app says to choose it again or try another copy. If a design in My designs cannot be read, the current editor stays open.
- If the shared folder sends the same old copy or the wrong design, the app keeps the local copy, shows its date and offers Try again.

## Test results

### Opening a design
- Five checks failed before the fixes and passed after them. They cover a failed read on the page and in the worker, a failed read from My designs, and two wrong replies from the shared folder. The open project, selection and saved recovery copy stayed in place.
- 105 tests passed in eight files. Lint passed on the changed files. The full typecheck passed.
- A test design over 32 MiB went into the folder and came back intact in a direct check. The limit stays at 128 MiB. The sandbox blocked local connections in 14 folder tests. No phone, live rental, slicer or printer was used.
