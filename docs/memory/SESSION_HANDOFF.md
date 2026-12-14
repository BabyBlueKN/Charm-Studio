# Session handoff

**Session 2026-12-14 (Claude, lead), cookie directive** — branch `claude/compassionate-fermat-ugoogk`. Owner made cookie cutter production readiness the top priority and approved PR #9's relief model as the editor foundation.

## Done

- Audit and P0–P4 backlog: [COOKIE_PRODUCTION_PLAN](../management/COOKIE_PRODUCTION_PLAN.md).
- PR #23 (this branch): path ops (`contours/src/paths.ts`), schema 14 design model (`document/src/design.ts`, `commands.setStampDesign`), memory. 497/497 unit.
- CX-06 accepted → PR #21 (65 mm stamp footprint per R23.5 §1, measured). CX-07 accepted → PR #22 (accuracy baseline: all critical dims within 0.05 mm).
- Main CI green after CX-01 (PR #18).
- Stamps now build from the design with one height per piece (`contours/src/design.ts`, `debossStamp` `detailHeights`, `StampArtwork.detailHeights`); exact B-rep test 4/2.5/2.5 rim/1.5 mm. Decision [L]: production path extends main's builder instead of porting PR #9's review-only preview engine (kept for later review features).

## In flight

- PRs #21, #22, #23 waiting for CI; merge when green (CHANGELOG/TEST_RESULTS conflicts likely, resolve by keeping both).
- PR #6 is with another session (`bb3ddbe` merge of main, not pushed at 10:37).
- Codex: account 1 at 91 % of 5 h (resets 13:05), account 2 at 92 % weekly (resets 12-18). Owner: if both run out, Claude codes the tasks.

## Next actions

1. Merge #21, #22, #23; then convert CX-07 footprint skips into assertions.
2. Editor UI on the design: convert an imported stamp into a design (trace regions → entities), object list, select, per-piece height field, delete, partial line delete via `paths.ts`.
3. Performance: teddy stamp build ~10 s and export 6–9 s vs 5 s targets; profile and optimise.
4. Object panel and selection UI on the design model; jumpsuit acceptance test (image now at `fixtures/artwork/jumpsuit.jpg`).

Owner decision 2026-12-14: use `fixtures/artwork/jumpsuit.jpg` and `fixtures/artwork/goat.png` for image testing from now on, not the teddy bear. Existing teddy tests were not rewritten. `goat.png` is a PNG conversion of the WebP copy the chat kept of the owner's upload (transparent background, 1200×1310), not the owner's original file.

## Open questions for the owner

None.
