## Changelog

### 2026-12-15 — Workspace W-12, part 1: your own shortcut keys and saved layouts

- **One list of shortcuts** (`state/shortcutRegistry.ts`): each action once, with its label, group, place and default keys. The key dispatch, the top bar and tool rail tooltips, the rail menus, the object menu and the shortcuts panel all read it, so they always show the key that works.
- **Shortcuts panel** (`?` or the keyboard button): every shortcut by group, with search by action or key. Click a key and press another to change it. If the key is taken in the same place, the panel says by what and asks before moving it. Remove a key, reset one, or reset all. Keys are kept in this browser.
- Changed keys also work in the 2D artwork view, on pieces and while cutting a line. Object list, sketch, number field and Escape keys are listed but cannot be changed.
- Actions that had no key can now be given one: New project, Export, Measure, Place on face, the four camera views, the side panels and the two built-in layouts.
- **Layouts** in the top bar: Default, Artwork editing (split view with both side panels), and your own named ones. A layout holds the open panels, their widths, the view, the split, the step bar and the print strip, not the theme.
- Fixed: the object menu showed H beside Hide, but H makes a hole. Hide or show is now Shift+H, which before did the same as H.
- Fixed: the print strip's fold was not remembered after a reload.
- Changed: shortcuts held together with Alt no longer run the action without Alt.
- The shortcuts panel keeps Tab inside, closes with Escape and returns the focus; no key reaches the model behind it.

## Test results

### 2026-12-15 · W-12 shortcuts and layouts (worker session, branch `claude/w12-shortcuts-33a6c8`)

- Typecheck and `npx eslint apps/web/src` clean. Vitest 645 passed, 5 skipped. Full Chrome suite on port 5673, after merging W-10: 87 passed, 0 failed, 14 skipped (14.8 min).
- New unit tests: no default key twice in one context, every default key reads back as itself, conflicts, moving and resetting keys, broken stored data, and keys and layouts surviving a reload (`shortcutRegistry.test.ts`, `layouts.test.ts`).
- New `e2e/shortcuts.spec.ts`, 3 tests: the panel (open with `?`, Tab kept inside, search, change a key and use it, conflict, reload, reset); changed keys in the 2D view acting on pieces and never on the stamp; saving a layout, switching and returning, also after a reload. axe finds no WCAG A/AA violation in the panel or the layout menu.
- Not covered by a test: changed keys while cutting a line, a changed peek key, and each newly assignable action except the left panel. Not checked: browsers other than Chrome, keyboard layouts other than US.
