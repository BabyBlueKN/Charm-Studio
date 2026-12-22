## Changelog

### 2026-12-21 3D Splitter: memory of a split by colour and then at the joints, measured in Chrome (CX-35h)

- **A Chrome test of memory over repeated splits** (`apps/web/e2e/split-memory.spec.ts`, only with `CHARM_MEMORY=1`, about 9 minutes): a painted figure of 394,558 triangles, made in the test, is split by colour and its body then at the joints, through the page as a user does it, and both are undone, three times. After each step it notes what the model worker's cutting library holds, the page's JavaScript heap (after collecting), what the 3D view holds on the graphics card (three.js geometries and textures), the workers alive, and the private memory of the tab's renderer process and of the GPU process as the system counts it. It checks that each step weighs the same in every round: the library exactly, the page heap within 32 MiB, the view's geometries and textures and the workers exactly, the renderer within 10 % + 128 MiB. Nothing grew, so nothing in the app was changed to free memory; how a split comes out is unchanged.
- For that, on the dev server only, `window.__charmStudio.splitter` gives what the model worker's library holds (`memory()`) and what the 3D view holds (`held()`, new on `PartsView`).
- The test figure (`packages/mesh/test/figure.ts`) can be painted `limbs`: arms, legs, tail and head in the blue of the skin, with a red mouth and no green or cap, so that the blue part left by a split by colour is the body with its limbs, which a split at the joints then cuts off, as on a turtle figure. Its shape and triangles are the same as before; the plain painting is unchanged.

- **The crash is not reproduced, and the owner's model has not been tried again.** On the current code the tab did not close with these figures, and nothing was found growing to fix. The owner's own figure, which closed the tab on an older branch with an early flat-seat version, has not been split again on this code: until it has, the crash is not known to be gone.
- **"Plan the parts" stops at "Parts, at most"** (`apps/web/src/split/worker.plan.test.ts`, new): the worker's plan of the test figure, painted `limbs`, takes at most one part fewer than "Parts, at most" (the rest is the last), a mirrored pair both or neither; with room for all, all 14 it finds worth taking. It fails with the limit taken out of `plan` (14 parts with 2 at most).

## Test results

### 2026-12-21 Memory of a split by colour, then at the joints, three times, in Chrome (CX-35h)

Chrome (installed, Playwright), dev server on port 5187, Windows 11; filling, connectors, flat seats and smooth seams on, as for everyone. A painted figure of 394,558 triangles (`paintedFigure` at 0.466 mm), never an owner's file. MiB; "renderer" is the private memory of the tab's renderer process, which holds the page and all its workers; "peak" its highest working set so far, which also covers the moments inside a step.

- `limbs` painting (the default of the test): Split by colour gives 4 colours, 4 parts, in 91–140 s; Split at joints on the body offers 5 joints and makes 9 parts in 48–64 s. Passed (8.5 min).

  | Round | Step | Library | Page JS | View geometries / textures | Renderer | Renderer peak | GPU process |
  |---|---|---|---|---|---|---|---|
  | 0 | opened | 16 | 20 | 3 / 1 | 474 | 814 | 326 |
  | 1 | colour | 863 | 21 | 10 / 1 | 1,446 | 1,570 | 323 |
  | 1 | joints | 863 | 22 | 20 / 1 | 1,396 | 1,570 | 301 |
  | 1 | undone | 863 | 21 | 4 / 1 | 1,358 | 1,570 | 337 |
  | 2 | colour | 863 | 22 | 10 / 1 | 1,465 | 1,570 | 321 |
  | 2 | joints | 863 | 22 | 20 / 1 | 1,431 | 1,570 | 322 |
  | 2 | undone | 863 | 22 | 4 / 1 | 1,430 | 1,570 | 345 |
  | 3 | colour | 863 | 22 | 10 / 1 | 1,455 | 1,598 | 317 |
  | 3 | joints | 863 | 23 | 20 / 1 | 1,388 | 1,598 | 303 |
  | 3 | undone | 863 | 22 | 4 / 1 | 1,376 | 1,598 | 337 |

- Plain painting (`CHARM_MEMORY_LOOK=plain`): 5 colours, 5 parts, in 90–93 s; the body then offers 1 joint (its hands and feet are green, so the blue arms and legs are too short), 6 parts in 24 s. Library 1,261 MiB after every colour, joints and undo step of all three rounds; page JS 21–22 MiB; view 12 / 14 / 4 geometries after colour / joints / undo in each round; renderer 1,750–1,850 MiB, peak 2,132 MiB; GPU process 299–349 MiB. (That run failed only on a check since dropped: the view holds 4 geometries after undo against 3 when opened, the same in every round; after a split it has drawn the lines from the parts to where they came from.)
- Workers alive after every step: the model worker and the geometry kernel's worker; the pegs worker, started by the model worker, ends after each use (it is not listed by the browser, so this is from the code).
- What grew: nothing. The library holds the same after each step of every round (the next step reuses what it holds), the page heap stays at 20–23 MiB, the 3D view frees what it no longer shows, and the renderer moves within about 100 MiB from round to round without rising. So no fix was made, and the engine is not rebuilt between splits (measured in CX-35g as worse while the old one waits to be collected).
- Not reproduced: the tab crash the owner saw at 394,000 triangles on an older branch with an early, more memory-hungry flat-seat version. With these figures and the current code the working set of the tab's renderer is at most 2,132 MiB. The OCCT kernel's WebAssembly has no reading of its own here; it is inside the renderer figure and does not take part in a split. `performance.measureUserAgentSpecificMemory` is not available, because the page is not cross-origin isolated.
- Checks: typecheck clean; eslint clean on the changed files; `vitest run packages/mesh apps/web/src/split packages/render` 383 passed, 2 skipped (the opt-in memory tests); on a first run 1 test failed that passed on the second run, not identified, as the summary only was kept; Chrome `model-split.spec.ts` + `clean-split.spec.ts` on port 5187: 42 passed (11.5 min); fold check valid.
