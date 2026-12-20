## Changelog

### 2026-12-20 Cookie Cutter shows every setting in the properties panel

- **Owner, 2026-12-20:** "the properties window should show all settings by default, without needing to click on show more tools. Less important settings will be collapsed and at the bottom."
- For a stamp, cutter or handle, Cookie Cutter's panel now ends with **All settings**. It holds the same groups as the 3D Editor's panel, each folded until opened:
  - Stamp settings, Cutter settings or Handle settings (standard, draft, wall and lip, recess, backing shape and the rest);
  - Move one shape of the picture;
  - Position (with Move by), Turn, and Measured size.
- The everyday settings stay at the top as before. "Show all tools" is gone for these parts. "Also changed" now says the settings are under All settings below.
- Position, Rotation and Measured size moved to `ui/Placement.tsx`, shared by both panels. In Cookie Cutter they use its everyday words: Turn instead of Rotation, and Measured size.
- **Owner decision recorded:** bundle Bambu Studio's printer settings files (AGPL-3.0, notices kept). The licence gate in PROJECT_STATE and RELEASE_CHECKLIST is closed.

## Test results

### 2026-12-20 Cookie Cutter properties, Chrome

- Typecheck and ESLint on the changed files pass.
- `simple-properties`, `simple-start`, `a11y`, `tabs` and `workspaces` passed (37), including a new test: every stamp and cutter setting is in Cookie Cutter, folded at the bottom, and opens in place. The plain-words, fit and WCAG contrast checks also run with every section open.
- Checked by eye in the app: the Bunny stamp shows All settings under More options.
