# Session handoff

**Session 2026-12-14 (Claude, lead), workspace redesign directive** — branch `claude/workspace-redesign` (own worktree, own dev port). Record: [WORKSPACE_REDESIGN](../management/WORKSPACE_REDESIGN.md).

- Done: W-01 to W-04 (shell, themes, 2D artwork view, split view, shared piece selection, shape drops onto the artwork base), Codex reviews WS-01 (REVISE, 12 findings) and WS-02 (REVISE, 8 findings) addressed, results in TEST_RESULTS. The WS-02 fixes (third commit) are not yet reviewed; PR #28 waits on the owner.
- PR #28 (W-01 to W-04) merged to main 2026-12-15 UTC on green CI. W-05 (one piece editor on the shared selection, text and picture drops, jumpsuit in the 2D view) is on `claude/w05-piece-editor`, which also carries the pieces-editor branch through `c467dba`; results in TEST_RESULTS.
- Owner 2026-12-14: the redesign must be a complete overhaul with a seamless flow. Roadmap gained W-13 (flow), W-14 (inspector, rail, right-click menu), W-15 (visual system); W-13 design in WORKSPACE_REDESIGN §5b; **slice 1 built** on `claude/w13-flow` (flow bar `state/flow.ts` + `ui/FlowBar.tsx`; Cookie Studio, picture import and text editor are pages via `.modal-backdrop.page`). Codex WS-03 returned REVISE (11 findings); fixed except compact narrow layout, fixes not re-reviewed. Page rule: open pages only through `openPage` in `state/pages.ts`; the workspace behind a page is inert and takes no keys. Next: slice 2 (Check page with fixes, export and printer as pages, collapsible bar), slice 3 (replace a set's starting artwork in place). Then W-06 onward. Stamp rebuild after an edit is still 5 to 10 s on the jumpsuit.
- Rule added: the surface used last owns the object keys (`keysTo` in `state/workspace.ts`; `objectsChosen` in `actions.setSelection`, `showStamp` in `state/artwork.ts`). Details in WORKSPACE_REDESIGN §7.

**Session 2026-12-14 (Claude, lead), cookie directive** — branch `claude/compassionate-fermat-ugoogk` (PR #23). Owner made cookie cutter production readiness the top priority, approved PR #9's relief model as the editor foundation, and asked for Chrome-first browser testing.

## Done

- Audit and backlog: [COOKIE_PRODUCTION_PLAN](../management/COOKIE_PRODUCTION_PLAN.md).
- Merged to main: PR #21 (CX-06, 65 mm footprint + lead accuracy follow-up), PR #22 (CX-07 accuracy baseline), PR #24 (lead fix: Open race in `advanced.spec.ts`, main green again).
- PR #23 (lead branch, includes main): path ops (`contours/src/paths.ts`); schema 14 design per stamp (`document/src/design.ts`); stamps built per piece height (`contours/src/design.ts`, `debossStamp` `detailHeights`); "Artwork pieces" section (`ui/DesignPieces.tsx`, `state/design.ts`): make editable, per-piece and multi-select height, leave out, delete, fill holes; Chrome is the default Playwright/CI browser. Chrome e2e cookie/import/app 29/29, unit 529/529.

## In flight (updated 2026-12-14 evening)

- Merged to main: PR #25, #26 (CX-10), #27 (CX-09).
- Lead branch `claude/compassionate-fermat-ugoogk` (PR to main opened at session end) carries: the pieces editor, Make lines and Cut part, WASM-fault kernel restart, located overlap errors, CX-12 (seat.ts, draft reuse, memory), CX-09 r2 (thickened line art), the faceted STL/3MF export with polyMesh fixes, and the passing jumpsuit acceptance test.
- CX-11 (assistant.spec CI flake) still queued, unassigned.
- Codex account 2 at its 95 % weekly gate until 18 Dec.

## Next actions

1. Interactive speed: piece edits are 5-6.7 s in Chrome (Node 3.1-3.4 s; contours and drafting about 1.9 s of that). Target < 1 s: incremental stamp regeneration for the changed pieces and a cheap preview while editing.
2. Import speed: trace + thicken 13.4 s in Chrome (thicken ~9 s since CX-10); target < 3 s.
3. The 32 jumpsuit details below 0.5 mm: auto-remove or widen per the standard (owner input may be needed: removal changes artwork).
4. Editor: zoom on the design map and numeric cut points; box selection; trim, extend and join in the UI; viewport highlight of selected pieces.

## Open questions for the owner

None.
