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

## In flight (updated 2026-12-14 15:20)

- Merged to main since: PR #25 (jumpsuit fixture + findings), PR #26 (CX-10 thicken keeps nested counters; jumpsuit adds), PR #27 (CX-09 centreline strokes, `contours/src/centreline.ts`).
- Lead branch (commit 23abd9a + uncommitted): pieces editor (design map selection, centre/size/rotate fields, duplicate, make solid, delete, add shape/text/picture, design resize; `apps/web/src/state/designOps.ts`, `ui/DesignPieces.tsx`); Make lines (CX-09 `centrelines`) and Cut part (pick two points on a line, preview, delete; `cutLine`/`lineSpan`/`nearestLine`); WASM faults restart the kernel (`kernel/src/occt/fault.ts`); height-overlap errors give a location; acceptance test `apps/web/e2e/jumpsuit.spec.ts` (Chrome, ~13 min).
- CX-12 (Codex account 1, worktree `../Charm-Studio-cx12`, uncommitted): jumpsuit set 30 s / 3 GB → 3.9 s / 105 MB in Node by cutting the V7 recess locally (`kernel/src/occt/seat.ts`), per-piece draft reuse, freeing OCCT temporaries. Lead review: code read, assumptions checked; tests, BRep validity and Chrome still to run.
- CX-11 queued (assistant.spec CI flake; preview config now has a 30 s action timeout).
- Codex account 2 is at its 95 % weekly gate until 18 Dec; account 1 available.

## Next actions

1. Finish the jumpsuit acceptance run (step 14 failed on overlapping heights; the error now says where; design saved to `apps/web/test-results/jumpsuit-failed-design.json` on failure).
2. Accept or revise CX-12 after lead tests (kernel tests, ACCURACY=1, MEMORY=1, BRepCheck on the jumpsuit V7 stamp, Chrome acceptance).
3. 32 jumpsuit details stay below 0.5 mm after thickening (warnings); decide auto-remove vs widen.
4. Viewport highlight of selected pieces; box selection; trim/extend/join in the UI.

## Open questions for the owner

None.
