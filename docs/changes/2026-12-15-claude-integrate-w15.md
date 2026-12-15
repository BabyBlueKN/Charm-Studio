## Changelog

### 2026-12-15 — Restyle (W-15) combined with snapping (W-08) and shortcuts (W-12)

- The shortcuts panel, layouts menu, snap menu, cookie library and drop label use the shared type sizes.
- Fixed: the shortcuts list scrolled under its search box and hint, the placement offset field was cut off in the status bar, the unsaved dot could cover the New button at 1024 px, and the scale text in the 2D bar wrapped.

## Test results

### 2026-12-15 · W-08, W-12 and W-15 together (lead, branch `claude/integrate-w15`, port 5373)

- Typecheck, lint and build clean. Vitest 677 passed, 5 skipped. Chrome 92 passed, 14 skipped, 0 failed.
- Looked at on screen: snap menu (light), layouts menu (dark), shortcuts panel (light, after the fix), Add panel at 1024 px (light).
