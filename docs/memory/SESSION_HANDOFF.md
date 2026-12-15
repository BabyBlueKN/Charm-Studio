# Session handoff

**Session 2026-12-14 (Claude, lead), workspace redesign directive** — branch `claude/workspace-redesign` (own worktree, own dev port). Record: [WORKSPACE_REDESIGN](../management/WORKSPACE_REDESIGN.md).

- Done: W-01 to W-04 (shell, themes, 2D artwork view, split view, shared piece selection, shape drops onto the artwork base), Codex reviews WS-01 (REVISE, 12 findings) and WS-02 (REVISE, 8 findings) addressed, results in TEST_RESULTS. The WS-02 fixes (third commit) are not yet reviewed; PR #28 waits on the owner.
- Next: W-05 merge the piece-editor branch (its `state/design.ts` wins; move `DesignPieces` selection to `pieceSel`), then text and picture drops and the jumpsuit/cow-face acceptance test; W-06 3D highlight and ghost; stamp rebuild time (11.8 s on the goat) is the main limit on the split view.
- Rule added: the surface used last owns the object keys (`keysTo` in `state/workspace.ts`; `objectsChosen` in `actions.setSelection`, `showStamp` in `state/artwork.ts`). Details in WORKSPACE_REDESIGN §7.

**Session 2026-12-14 (Claude, lead), cookie directive** — branch `claude/compassionate-fermat-ugoogk` (PR #23). Owner made cookie cutter production readiness the top priority, approved PR #9's relief model as the editor foundation, and asked for Chrome-first browser testing.

## Done

- Audit and backlog: [COOKIE_PRODUCTION_PLAN](../management/COOKIE_PRODUCTION_PLAN.md).
- Merged to main: PR #21 (CX-06, 65 mm footprint + lead accuracy follow-up), PR #22 (CX-07 accuracy baseline), PR #24 (lead fix: Open race in `advanced.spec.ts`, main green again).
- PR #23 (lead branch, includes main): path ops (`contours/src/paths.ts`); schema 14 design per stamp (`document/src/design.ts`); stamps built per piece height (`contours/src/design.ts`, `debossStamp` `detailHeights`); "Artwork pieces" section (`ui/DesignPieces.tsx`, `state/design.ts`): make editable, per-piece and multi-select height, leave out, delete, fill holes; Chrome is the default Playwright/CI browser. Chrome e2e cookie/import/app 29/29, unit 529/529.

## In flight

- PR #23: merge when CI passes (then main has everything above).
- CX-09 (Codex account 2, worktree `../Charm-Studio-cx09`, branch `codex/cx-09-centrelines` from 4f6fb23): thin traced lines to centreline strokes in `contours/src/centreline.ts`; no Playwright. Review deviation numbers and tests before accepting. CX-08 is the closed flake ID (PR #24); do not reuse it.
- Peer sessions share this checkout; stage only your own hunks.

## Next actions

1. Partial line delete in the UI: pick two points on a stroke piece (`paths.ts` `removeSpan`), preview, delete; convert thin traced regions to strokes (medial axis, `contours/medial.ts`).
2. Fill hole / make hollow / solid on pieces; add text, shape, image pieces into a design; move/scale pieces with numeric fields; viewport highlight of selected pieces.
3. Performance: teddy stamp ~10 s and export 6–9 s vs 5 s targets (CX-07 numbers); seed CX-06 re-solves from the last ratio.
4. Jumpsuit acceptance e2e once the owner adds the image.

## Open questions for the owner

Jumpsuit image for `fixtures/artwork/`.
