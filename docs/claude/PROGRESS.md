# Claude progress — artwork editor, UI, image processing, AI and visualisation

Branch `claude/artwork-ai-editor`; cloud worktree `/home/user/Charm-Studio-Claude` (own `node_modules`); dev server `npm run dev:claude` (port 5174). Fast-forwarded to `integration/multilevel-studio` 6bc0f72 (schema 12) on 2026-12-13; no history rewritten.

## Completed
| Item | Files | Status |
|---|---|---|
| UI and reuse audit | `docs/claude/UI_AUDIT.md` | Done (self-review) |
| Editor architecture, contract gap requests | `docs/claude/ARTWORK_EDITOR_ARCHITECTURE.md` | Requests §4.1 1–5 adopted by Codex in schema 12; 6 and triangle picking deferred |
| Artwork tree + selection model: relief draft by persistent ID (entity → contour → segment), legacy fingerprinted ordinal stamps; toggle/range/kind/size/treatment/colour/label/glyph selection; pure treatment, exclusion and lock edits; revisioned commit | `apps/web/src/editor/artworkTree.ts` (+ test) | Implemented, 13 tests. All Codex review findings on e9ee87d addressed in cfadc54 |
| Independent review of relief preview engine | `docs/claude/REVIEW_RELIEF_ENGINE.md` | R1 (nested features rejected) blocks both benchmarks |
| Offline image conversion: 4-point perspective rectification, exact quarter turns/mirror, deterministic Lab k-means colour segmentation (border/alpha background, merging), per-colour tracing via shared contours into one registered mm frame → schema 12 draft | `apps/web/src/imaging/{geometry,segment,layers}.ts` (+ test) | Implemented, 9 tests. Not wired into the import dialog yet |

## Interfaces consumed
`@charm-studio/document`: ReliefArtwork, ReliefEntity, ReliefContour, Treatment, ReliefReply, applyRelief, validateRelief, DocumentStore, StampNode, profile helpers. `@charm-studio/contours`: traceRaster, defaultContourOptions, ringArea, Raster/Region/Vec2. `@charm-studio/defaults`: reliefTargets. `@charm-studio/core`: newId, stableStringify. No shared package modified.

## Missing dependencies
Fixes R1–R7 in the engine review (nested features above all); per-triangle geometry IDs; draft↔stamp link; teddy-jumpsuit and baby-goat reference images (not in the repository); owner decision on the experimental 4 mm / 2 mm targets.

## Test results (2026-12-13, Linux, Node 22.23.5, this worktree at 7df9dc2)
- typecheck: pass. lint: pass.
- `npm test`: 487 passed, 1 failed (51 files). The failure is `packages/persistence/test/storage.test.ts` › duplicated tab. Cause found: Node 22 has no `navigator.locks`, so the persistence heartbeat fallback runs, and it does not give a duplicated tab a new session ID. Codex sees a pass on Node 26 (Web Locks present). Reported to Codex; not changed here.
- Playwright: NOT RUN (no visible UI change yet).

## Known limitations
Nothing is exposed in the UI yet. Segmentation runs on the calling thread when used directly; it must run in a worker before UI integration (cost ≈ one Lab conversion and k distance checks per pixel; not measured). Colour segmentation is flat-colour oriented: photographs with shading will need the AI-assisted labelling path or manual merging. Segment/outline-level treatment commands are disabled until the engine builds mixed walls.

## Integration readiness
`apps/web/src/editor` and `apps/web/src/imaging` are app-only and ready for Codex review/integration. Next: relief editor panel behind a hidden flag using `reliefPreview`, worker wrapper for imaging, then import-dialog integration.
