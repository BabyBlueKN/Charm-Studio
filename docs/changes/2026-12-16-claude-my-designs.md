## Changelog

### My designs

- Every design is now kept by itself, in this browser on this computer. **My designs** (in the bar, or Ctrl+O) shows them as pictures, newest first: open one, copy it or delete it. The start screen shows the last two. A design saved as a file opens from the same page.
- **New** and opening another design no longer throw the present one away, so they no longer ask. They ask only when the browser could not keep it.
- The same design open in two windows is never overwritten: the second one is kept beside the first, and the app says so.
- A change made in the last second before the page is closed or reloaded is no longer lost.

### Filling for cookie sets

- After saving a cookie set, the steps now say to set "Sparse infill density" to 100% in Bambu Studio. The files hold shapes only, so the slicer would start with its own lower value. The owner found the handle a lot stronger at 100%, which is also what the standard asks for.

## Test results

### My designs, 2026-12-16

- Unit: `persistence/test/designs.test.ts` (one entry per design, two windows, copy, delete, picture), `storage.test.ts` (the last change when the browser drops the final write, nothing older over something newer, nothing back after New).
- `apps/web/e2e/designs.spec.ts` (Chrome, 1024 × 768): make, leave at once, open again, change, copy, delete, reload, two windows, a file, and a browser that refuses storage. No accessibility violations in light and dark.
- Measured: a heart set reloaded 0.3 to 0.8 s after it was made was lost in 3 of 6 tries before the localStorage copy, and in none of 8 after it.
- Not tested: other browsers, hundreds of designs, a disk that is really full. Browsers may clear this storage, so the page says to save a file as well.
- The first online run failed one storage test: a last change made in the same millisecond as the save before it was not brought back. The copy made at closing now wins in that case. The storage tests then passed ten runs in a row (five of six failed before).
