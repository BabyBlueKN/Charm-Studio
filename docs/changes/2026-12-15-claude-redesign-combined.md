## Changelog

### Redesigned screens combined

- W-16a to W-16d, W-18, W-20a, W-20b and W-21 work together: tabs, welcome screen, start pages, properties panel, simple check and export pages, Settings window, true colours and the view cube. Each has its own change record.
- The name page now follows the twist lock switch. Before, switching it off changed nothing and the set still got the twist-lock handle.
- The top bar no longer overflows by one pixel at 1024 pixels wide.
- In the Cookie Cutter tab, the messages about problems and thin lines now appear under the Size section. Before, they appeared above it shortly after a size change and pushed the slider 188 pixels away from the pointer.
- Choices in Settings and the buttons beside a selected piece also fit with a wider system font.
- CI: the browser tests run on three machines, and a failed test keeps its page record for 7 days.
- Picture page: opening the photo card no longer shows dark text on the blue button for about 0.1 s.

## Test results

### Combined redesign, 2026-12-15

- Walked as a first-time user in Chrome at 1440 x 900: welcome, shape, finished set, settings, export, 3D Editor, Sketch. No console errors.
- Typecheck and ESLint clean; Vitest 746 passed, 5 skipped.
- Full Chrome suite at 818d008, with other suites sharing the computer: 125 passed, 5 failed, 14 skipped.
  - `import.spec.ts:264` hit its time limit and passed when repeated (1.2 min).
  - `visual.spec.ts:83` found the one-pixel overflow above; passes after the fix.
  - `simple-finish.spec.ts:204` (light and dark) and `simple-properties.spec.ts:223` expected behaviour another part of the redesign had changed: later steps wait until there is a cookie, and the Cookie Cutter tab always shows the properties panel. Tests updated; they pass.
- The full suite was not repeated locally after these changes; the affected files were.
- CI on d4cfbac (Linux, wider font): 125 passed, 5 failed, 14 skipped. Two were the Settings choice "Automatic" cut off, one the piece buttons running out of the view, one the ribbon folding a group the test expected open, and one the slider pushed away by the thin line message (measured here: 188 px, about 360 ms after the change). All fixed; `settings`, `tabs`, `simple-properties` and `printability` pass here with Verdana in place of the system font: 15 passed.
- CI on 2adcd23: lint, types, unit tests, build and all browser tests pass; the production build check failed because its five tests started in the simple tab. Its setup now opens the whole modeller: 5 passed here. `tools/test-charm-mcp.mjs --browser` passes too (review, apply, undo, stay connected, redraw stand-in).
- CI on e271752: all but one browser test pass, and the production build check passes. The contrast check on the photo page met the button while its blue was still fading to white under dark text (measured here before and after the fix). `simple-start`: 9 passed.
