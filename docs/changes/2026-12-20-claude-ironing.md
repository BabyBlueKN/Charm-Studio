## Changelog

### 2026-12-20 Smooth the top (Orca research item 6)

- A third choice under **Printing**, beside the brim and seam: **Smooth the top**. The options are As the slicer decides (default), No, Only the very top, and Every flat top. It is written as Bambu's `ironing_type` (`no ironing`, `topmost`, `top`) and saved with print settings, not with Shapes only.
- With nothing chosen, nothing is written. The standard sets no ironing, and none of its settings change.
- Design format: schema 23, with an optional `ironing` on a part. Older projects open unchanged.
- The bundled Bambu settings (profiles 02.09.00.89) are already newer than the installed Bambu Studio's own (02.09.00.74) and its downloaded update (02.09.00.83). Nothing else needed adding after the owner's 2026-12-20 licence decision.

## Test results

### 2026-12-20 Ironing

- Unit tests: 1443 passed. The two heavy kernel tests (cutter gaps, goat DuoLock ears) timed out while the browser tests ran at the same time; they pass on their own and this change does not touch them. Updated tests cover the ironing setting, save and reopen, and opening a schema 21 project.
- Chrome: `my-filaments`, `simple-properties`, `way-up` and `a11y` passed (21). The export test now also finds `ironing_type` `topmost` on the cutter.
- Typecheck and ESLint pass.
- Not run: slicing a file with ironing in Bambu Studio.
