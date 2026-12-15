# Test Plan

## Layers

| Layer | Tool | Location | Runs |
|---|---|---|---|
| Unit (math, document, commands, snapping, alignment, migrations) | Vitest | `packages/*/src/**/*.test.ts` | `npm test` |
| Geometry accuracy (kernel, analytic fixtures) | Vitest + OCCT WASM in Node | `packages/kernel/test` | `npm test` |
| Export validation (independent) | Python 3 + trimesh + numpy, FreeCAD headless when available | `tools/validate` | `npm run validate` |
| End-to-end browser | Playwright (system Edge; `PW_BROWSERS=all` adds Chrome, Firefox, WebKit) | `apps/web/e2e` | `npm run test:e2e` |
| Rendering | Pixel checks on saved images (`render.spec.ts`) | `apps/web/e2e` | `npm run test:e2e` |
| Accessibility | axe-core, WCAG 2.1 A/AA (`a11y.spec.ts`) | `apps/web/e2e` | `npm run test:e2e` |
| Memory and recovery | GPU/JS/WASM memory over repeated rounds, kernel crash, broken files (`hardening.spec.ts`) | `apps/web/e2e` | `npm run test:e2e` |
| Production build | Smoke test under the production CSP (`smoke.spec.ts`) | `apps/web/e2e` | `npm run test:e2e:prod` |
| Performance | Playwright + in-app frame timer (`perf.spec.ts`, headed) | `apps/web/e2e` | `PERF=1 npx playwright test perf --headed` |
| Slicer compatibility (Phase 7) | Bambu Studio CLI | `tools/bambu`, `tools/validate` | `npm run validate` (Windows dev machine) |
| Lint and module boundaries | ESLint | `eslint.config.js` | `npm run lint` |
| Continuous integration | GitHub Actions: lint, types, unit, build, e2e and production smoke on Chromium | `.github/workflows/ci.yml` | every push and pull request |

## Phase 1 test inventory

- Every primitive: exact volume and bbox vs analytic formula, default and non-default parameters, degenerate parameter rejection (zero/negative sizes, radius > half width).
- Transforms: position/rotation/scale composition; non-uniform scale bbox.
- Booleans: box − centred through-cylinder volume = `w·d·h − π r² h`; union of overlapping boxes; intersect of box and sphere; nested groups; hole-only group.
- Undo/redo: randomised command sequences return to identical state.
- Serialization: round trip; migration from fixture v0 → current; corrupted / hostile JSON rejected.
- Snap/align/distribute math with hand-computed expectations.
- STL export: binary layout, triangle count, independent watertight + volume + bounds checks (±0.01 mm on planar extents).
- STEP export: file parses; independent re-measurement when FreeCAD is available.
- e2e: app loads without console errors; add each primitive; select; edit numeric dimension; undo/redo; group as hole; export STL download produced; save/reload project; autosave recovery.
- Performance: FPS during scripted orbit with 50 primitives; transform commit latency.

## Fixtures
- Analytic: unit cube, 20 mm box, cylinder r10 h20, sphere r10, box-minus-cylinder.
- Permanent artwork fixtures (spec §18.1): the owner's goat (`goat.png`, and `goat.svg`, its vector twin made by `tools/fixtures/goat-svg.mts`) and jumpsuit (`jumpsuit.jpg`, `jumpsuit-decoded.png`) in `fixtures/artwork`. They replaced the teddy bear on 2026-12-15 (owner). Text fixture: "Happy Fullmonth."

## Rules
- Tests must pass before a phase is declared done. Failures are recorded, not hidden.
- Results with dates, versions and hardware go in TEST_RESULTS.md.
