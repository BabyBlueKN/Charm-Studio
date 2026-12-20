## Changelog

### 2026-12-20 Brim ears and seam per part (Orca research items 1 and 3)

- **Owner, 2026-12-20:** "Start incorporating some of the most useful features that suits charm studio". Taken from the research's suggested order: brim ears and seam first, since they are small, help cookie parts, and do not touch the standard's settings.
- **Help it stick to the plate:** As the slicer decides (default), Nothing extra, Small ears at the corners, or A full ring around it. Written as Bambu's `brim_type` (`no_brim`, `brim_ears`, `outer_only`). Handles and lock parts never get a brim, as the standard sets.
- **Where each layer starts:** As the slicer decides (default), At the back, At the nearest corner, or Scattered. Written as `seam_position` (`back`, `nearest`, `random`).
- **Where to find them:** Cookie Cutter, **All settings → Printing** (folded), and the 3D Editor's **Get ready to print** panel. They are saved with print settings; Shapes only leaves them out.
- With nothing chosen, nothing is written, so files come out exactly as before. They are applied after the standard's settings on cookie parts, and change none of those settings.
- Design format: schema 22, with optional `brim` and `seam` on a part. Older projects open unchanged. A saved file with a brim on a handle is refused.

## Test results

### 2026-12-20 Brim and seam

- Unit tests: all 1445 pass. New ones cover the command with undo, save and reopen, older projects, refusal on handles, and the export settings: nothing written when nothing is chosen, applied after the standard, never a brim on a handle.
- Chrome: `simple-properties`, `a11y`, `way-up`, `export`, `my-filaments` and `workspaces` all pass (33). A new test sets ears and back seam on the goat cutter, saves with Fine detail, and finds `brim_type` `brim_ears` and `seam_position` `back` on the cutter only.
- Typecheck and ESLint pass.
- Not run: slicing a file with ears in Bambu Studio, or a printed test.
