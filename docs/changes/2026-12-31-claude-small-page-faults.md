## Changelog

### 3D Imagine on desktop

- Reloading Prepare or Split reopens the saved model at the same step in that browser tab.
- Turning the view while a model comes into Edit keeps the chosen view.
- The Paint clip stays clear of the tool panel and hides when there is no room.
- The design file warning about loose pegs also works after reloading Edit. The browser records whether the model had loose pegs when linking it to the design. Older links acquire that information the next time the model and design are linked.

## Test results

### Desktop reload, view, clip and loose peg regressions

- Unit coverage uses a synthetic block, simulated browser storage and the model workers. Clip placement uses a 1280-pixel window.
- Shared model and clip suites passed 77 tests in 312.21 seconds. Project recovery, joined workspaces and file settings passed 13 tests in 5.93 seconds. `npm run typecheck` and ESLint on the changed web files passed.
- Browser tests were not run. The reload spec checks both steps. Tests for explicit library opening now set the model aside first.
