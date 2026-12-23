## Changelog

### 2026-12-22 The last fixed key names follow your own keys (W-12, fix)

- While cutting a line in the 2D view, the tooltips of "Delete part" and "Other part" always said Enter and O. They now show the keys you chose, or none when the action has no key.
- The message after choosing a side to build on always said "press W". It now names your key; without one it says to choose Surface.
- The menus on empty space in the 2D and 3D views, which the roadmap note also named, already showed the changed keys. They are now covered by a test.

## Test results

### 2026-12-22 · Key names in tooltips, menus and messages · Windows, Chrome

- `keyLabels.test.ts` (new) reads the source of the app and fails on a changeable default key written out in a text, such as "(O)" or "press W". It does not look for Enter, Delete, Escape or arrows, which also have fixed uses, nor for digits in brackets.
- `shortcuts.spec.ts` (new test): changes six keys and checks both cut tooltips, the empty-space menus of both views and the message, then takes the key of Workplane away.
- Without the change in `ArtworkView.tsx` or without the one in `actions.ts`, both tests fail.
- `npm run typecheck` and `npm run lint`: pass (0 errors, 6 warnings). Vitest on `apps/web/src/ui` and `apps/web/src/state`: 276 passed. In Chrome on the dev server: `shortcuts.spec.ts` 4 passed, `artwork.spec.ts` and `menu.spec.ts` 23 passed.
- Not run: the full test suites and the production build. Self-review only.
