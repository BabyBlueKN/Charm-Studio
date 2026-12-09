# Test results

Only results that were actually produced are recorded here. "Not run" means not run.
Machine: Windows 11 Pro, Intel UHD Graphics (ANGLE / Direct3D 11), Node 26.15.0, Microsoft Edge 158.0.4370.61.

## Phase 1 (2026-12-09)

### Automated tests

| Suite | Command | Result |
|---|---|---|
Final run, after the review fixes:

| Suite | Command | Result |
|---|---|---|
| Unit + geometry (Vitest) | `npm test` | **88 / 88 passed** (document 15 + 27 review regressions, kernel primitives 28, kernel evaluator 8 + 7 review regressions, expression parser 3) |
| Typecheck | `npm run typecheck` | clean |
| Lint | `npm run lint` | **not available**: no lint script or linter is configured yet (gap against AGENTS.md) |
| End-to-end (Playwright, Edge) | `npm run test:e2e` | **10 / 10 passed**; 1 skipped (the perf benchmark, opt-in) |

(Before the review fixes: 54 / 54 unit and 8 / 8 end-to-end.)

End-to-end coverage: app loads with a ready kernel and zero console errors; add primitives and edit
dimensions with expressions (invalid input rejected); viewport click, shift-click, Escape, box select;
undo/redo; box with a cylinder hole grouped then exported to STL with the volume within 0.05 % of
20³ − π·5²·20; STEP export header and millimetre units; save then open round-trip; reload reopens the
autosave; a simulated crashed tab (no clean shutdown, stale heartbeat) offers recovery and restores the
last edit; a second tab neither offers recovery for a live tab nor overwrites its autosave; numeric
fields keep full precision, Escape discards a draft, and locking disables dimension fields. Every test
fails on any console error.

### Independent validation (`npm run validate`)

Fixtures are exported through the real export path and checked by a separate Python program
(trimesh 4.7.4) against values computed from formulas, not from the app.

| Check | Result |
|---|---|
| STL: watertight, consistent winding, single body, no degenerate triangles, volume, bounds ±0.01 mm | **13 / 13 passed** (20 mm box, offset 37.5 × 12.25 × 3.1 box with non-default dimensions, cylinder, sphere, torus, cone frustum, rounded box, tube Ø30 wall 2.4, pyramid 24 × 16 × 9, hexagonal prism Ø20, box rotated 90° about Z, mirrored wedge, box − cylinder hole) |
| STEP: re-import in FreeCAD 26.3 (`freecadcmd`), one valid closed solid, volume rel. 1e-5, bounds ±0.01 mm | **13 / 13 passed** (same 13 cases; FreeCAD installed with Khoi's approval on 2026-12-09) |

`npm run validate` total: **26 passed, 0 failed, 0 not run**.

The first STEP run failed the torus on bounds (14.07 mm instead of 13 mm) with an exact volume. The
cause was the checker: FreeCAD's `BoundBox` bounds a torus's control polygon (13 / cos 22.5° = 14.07).
The checker now uses `optimalBoundingBox`, which measures the surfaces; the tolerance was not loosened.

Findings the validator caught during development, all fixed with regression coverage:
- the sphere STL had two degenerate pole triangles and was not watertight; export meshes are now welded
- the torus export produced 191k triangles; export tessellation is now 0.005 mm / 0.1 rad (52,654 triangles)

### Performance (`$env:PERF='1'; npx playwright test perf --headed` in apps/web)

50 mixed primitives (5 of each kind), 1600 × 900 viewport, quality render mode.

| Metric | Before fix | After fix |
|---|---|---|
| Cold evaluation of 50 objects | 908 ms | 536–572 ms |
| Orbit frame time (avg / p95) | 24.9 / 25.5 ms | 24.9 / 25.5 ms (**40 FPS = display refresh**; an idle rAF loop also runs at 40 Hz on this machine, so rendering keeps up with every frame) |
| Triangles drawn | 152,947 | 152,947 |
| Move one object → next rendered frame (median / max of 15) | 455 / 477 ms | **50 / 103 ms** (includes waiting two frames) |
| Edit a torus parameter → rebuilt and drawn (median / max of 10) | 642 / 667 ms | 237–247 / 269 ms |

The fix: the evaluator yielded with `setTimeout(0)` after every node, which browsers clamp to about
4 ms, so a 50-node scene spent about 200 ms just yielding. It now yields on a time slice through an
unclamped task. Rotated objects' world bounds are memoised. `preserveDrawingBuffer` was removed.

Re-run after the review fixes (same scene and machine; the display was now running at 60 Hz):

| Metric | Result |
|---|---|
| Cold evaluation of 50 objects | 561 ms |
| Orbit frame time (avg / p95) | 16.7 / 16.9 ms (**60 FPS = display refresh**) |
| Move one object → next rendered frame (median / max of 15) | 33 / 125 ms |
| Edit a torus parameter → rebuilt and drawn (median / max of 10) | 256 / 284 ms |

Not measured yet: trackpad navigation; a discrete GPU; scenes with more than 50 objects.

### Manual browser checks (self-review, not independent)

Done in the in-app browser against the dev server: gizmo move snaps and is one undo step (0 ms kernel
time thanks to the cache); resize maps onto primitive parameters (torus R 16.5 / r 3); rotate, drop to
plate, undo/redo; workplane on a side face places new objects on it; box minus cylinder volume
6994.6903508 mm³ against an analytic 6994.6903509 mm³.

### Independent review (Codex CLI, read-only, 2026-12-09)

Codex reviewed the Phase 1 source and recommended keeping the phase open. Findings: **1 critical,
14 major, 2 minor**. All were fixed, and each has a regression test where practical
(`packages/document/src/review-fixes.test.ts`, `packages/kernel/test/review-fixes.test.ts`, e2e).

- Critical: saving could mark edits made during the write as saved, and a file handle could outlive
  its project (a later save overwrote the wrong file). Fixed with a document revision counter and a
  handle bound to the project id.
- Major: Euler decomposition switched branch too early near ±90°; resize changed untouched dimensions
  and clamped torus/rounded-box parameters silently; nested ungroup and group+child mirror/align
  applied twice; duplicate offset was applied in the parent frame; locks were only enforced in the UI;
  empty and far-from-origin exports were allowed; schema-0 migration dropped scale magnitudes; stale
  kernel results could be measured; workplane changes and drop-on-face were not single undo steps;
  workplanes and placement used display triangles instead of the exact surface; OCCT temporaries leaked
  on group errors; STL encoding ran on the UI thread; numeric fields rounded the committed text and
  could commit twice on blur; autosave and crash recovery were shared between tabs.
- Minor: Resize looked active for groups while the viewport used Move; lock state did not disable
  every control.

Found by the new regression tests (not by the review): exact face snapping never matched a face,
because replicad's `pointOnSurface` expects normalised UV parameters while `uvCoordinates` returns raw
ones, so every pick silently fell back to the display triangles. Fixed; the tests cover a cylinder and
a mirrored, rotated box.

The fixes themselves have not had a second independent review yet.
