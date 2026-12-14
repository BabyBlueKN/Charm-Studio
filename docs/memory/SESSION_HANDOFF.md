# Session handoff

**Session 2026-12-14 (Claude, lead), cookie directive** — branch `claude/compassionate-fermat-ugoogk` (PR #23). Owner made cookie cutter production readiness the top priority, approved PR #9's relief model as the editor foundation, and asked for Chrome-first browser testing.

## Done

- Audit and backlog: [COOKIE_PRODUCTION_PLAN](../management/COOKIE_PRODUCTION_PLAN.md).
- PR #23: path ops (`contours/src/paths.ts`); schema 14 design per stamp (`document/src/design.ts`: entities, strokes, treatments, outline, locks; `setStampDesign` with generated outlines); stamps built from the design with one height per piece (`contours/src/design.ts`, `debossStamp` `detailHeights`); conversion `designFromOutlines`; "Artwork pieces" inspector section (`ui/DesignPieces.tsx`, `state/design.ts`); Chrome as default Playwright/CI browser. Unit 519 + 2 known skips; cookie/import/app e2e 27/27 in Chrome and Edge.
- PR #22 (CX-07 accuracy baseline) merged. PR #21 (CX-06 65 mm footprint) accepted, CI blocked only by the main flake below.
- PR #24: fixes main CI (advanced.spec Open race after PR #6).

## In flight

- Merge order: #24 (main green) → #21 → #23. Each merge conflicts the others only in CHANGELOG/TEST_RESULTS: resolve with `git merge-file --union`.
- After #21: turn CX-07's named footprint skips into assertions (65.00 ± 0.05).
- Peer sessions share this checkout (Layerling/licence edits, PR #6, #20); stage only your own hunks.

## Next actions

1. Partial line delete in the UI: pick two points on a stroke piece (`paths.ts` `removeSpan`), preview, delete; convert thin traced regions to strokes (medial axis, `contours/medial.ts`).
2. Fill hole / make hollow / solid on pieces; add text, shape, image pieces into a design; move/scale pieces with numeric fields; viewport highlight of selected pieces.
3. Performance: teddy stamp ~10 s and export 6–9 s vs 5 s targets (CX-07 numbers); seed CX-06 re-solves from the last ratio.
4. Jumpsuit acceptance e2e once the owner adds the image.

## Open questions for the owner

Jumpsuit image for `fixtures/artwork/`.
