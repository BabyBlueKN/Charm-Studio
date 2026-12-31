## Changelog

### 3D Imagine on desktop

- Reloading Prepare or Split reopens the saved model at the same step in that browser tab.
- Turning the view while a model comes into Edit keeps the chosen view.
- A clip that comes by itself, as that of Paint does, lies close to its button and hides nothing that can be pressed in the panel. Where there is no such place it does not come.
- The design file warning about loose pegs also works after reloading Edit. The browser records whether the model had loose pegs when linking it to the design. Older links acquire that information the next time the model and design are linked.
- Edit: a shape added with one click is looked for a free place on the grid, so that at a step of 10 or 20 mm it never touches another one.

## Test results

### Desktop reload, view, clip and loose peg regressions

- Unit coverage uses a synthetic block, simulated browser storage and the model workers. Clip placement uses a 1280-pixel window.
- Shared model and clip suites passed 77 tests in 312.21 seconds. Project recovery, joined workspaces and file settings passed 13 tests in 5.93 seconds. `npm run typecheck` and ESLint on the changed web files passed.
- Browser tests of the first version were not run; those of this one are below. The reload spec checks both steps. Tests for explicit library opening now set the model aside first.
- The clip: unit tests for a free place in the panel and for a panel without one; `clips.spec.ts` checks in the browser that nothing one can press is under it. `model-split.spec.ts` and `clean-split.spec.ts` begin every load with the start page, as they are not about opening the model again.
- `nearestFree.test.ts`: twenty shapes round a wide one at a grid step of 10 and of 20 mm, none touches another.
- Browser: `clips` 3 of 3, `clean-split` 4 of 4 and `model-split` 40 of 40 in full, the first 20 of them before 572 came in.
