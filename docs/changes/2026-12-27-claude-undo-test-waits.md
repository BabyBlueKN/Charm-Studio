## Changelog

### 2026-12-27 - The undo test of the 3D Editor waits for the parts

- `editor-tab.spec.ts` adds two sets quickly. On a slow computer "Make room" then rightly is an undo step of its own, and the test took one step too few back. It now waits until each part has its place. The app is unchanged.

## Test results

### 2026-12-27 - The undo test of the 3D Editor (branch `claude/undo-test-waits`)

- Failed on GitHub for pull request 316 and once on the busy PC. With the wait it passed four times in a row on the busy PC (the spec file of main, copied into another work folder).
