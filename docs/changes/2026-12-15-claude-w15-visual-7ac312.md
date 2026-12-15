## Changelog

### 2026-12-15 — Visual system on every screen (W-15, restyle half of W-11)

- One documented system for type, spacing, corners, shadows, icons, controls and states: [VISUAL_SYSTEM](docs/design/VISUAL_SYSTEM.md). Before and after pictures of 24 screens in both themes are in `docs/design/w15/`.
- **Pages** (cookie studio, text, picture import, printing, export) share one frame: a 40 px header that holds the tabs, scrolling content, and a docked footer with the actions. Preview on the left, 360 px of settings on the right.
- **Controls** are 26 px high with one width per column, so fields, menus and sliders line up. Dropdowns no longer cut off their text.
- **Fixed on the way:**
  - the picture import outline was almost invisible in the dark theme, and did not repaint on a theme change;
  - the sketch editor kept a white drawing surface in the dark theme, and its constraints were hidden behind the footer;
  - the stamp text box showed one clipped line;
  - the shape page preview was oversized and partly covered;
  - the geometry export and recovery dialogs had no standard header;
  - the save row of the printer page was broken over two lines;
  - messages and the measure panel covered the print strip.
- `styles.css` now holds only the app's structure; component styles are in `ui/visual.css` and all colours are tokens in `workspace.css`. Dead and duplicate rules are gone.
- Labels, test ids and behaviour are unchanged.

## Test results

### 2026-12-15 · W-15 visual system (branch `claude/w15-visual-7ac312`)

- New `ui/visual.test.ts`: colours appear only as tokens, no undefined token is used, and every colour token has a dark value (except the cookie and brand colours).
- New `e2e/visual.spec.ts`, dark theme at 1024 × 768: pages fit, controls are 26 px high, the text box shows its lines, the import outline is legible and repaints on a theme change, and the shape, text, picture, printing and sketch screens pass the axe WCAG A and AA checks.
- Full run on the branch merged with main at `82a5c21`: typecheck, lint and build clean; Vitest 645 passed, 5 skipped; Chrome 87 passed, 14 skipped (13.7 min). The picture page is tested with the owner's goat.
- Checked by eye at 1280 × 800 and 1024 × 768 in both themes. Browsers other than Chrome were not checked.
