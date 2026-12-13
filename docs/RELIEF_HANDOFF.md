# Parallel implementation agreement

Baseline 23ba5c4. Use docs/REQUIREMENTS.md and reference/charm-cookie-cutter/CURRENT_STANDARD.md with the owner assignment. No separate consolidated brief supplied. Keep R23.5 and P1 in force. The experimental 4 mm raised and 2 mm hollow targets require review and physical testing. Never reinterpret a saved part.

## Claude handoff
Import ReliefArtwork, ReliefCommand, applyRelief, ReliefRequest and ReliefPreview from @charm-studio/document. See packages/document/src/relief.test.ts. Project schema 11 adds optional project.relief, an independent design draft outside the scene and exports. Schema 10 upgrades without converting nodes. Use one readable Y-up mm master, CCW outer, CW holes, implicit closure. Use core newId once per entity, glyph occurrence, contour, directed segment and treatment. Preserve across moves and history. Split edges keep the original start ID and mint the new start. Geometry ID is relief/<entity ID>. Segment overrides reference treatments. Never use triangle indices as identity.

Replace the complete draft in one transaction after user acceptance. Pass store.project.id and store.revision captured before proposing. Discard stale replies, including after load or history changes. Undo and redo use global project history. Validate structure at input and geometry in worker. Do not bind untrusted AI output directly to commands. Keep existing paired loopback review. Publish breaking changes here before changing consumers.

## Delivery order and ownership
1. Codex owns core, defaults, document, contours geometry, kernel, typography geometry, catalog, printopt, bambu3mf, tools/validate and manufacturing references. Contract stage covers persistence, identity, revisions and history.
2. Claude owns apps/web, render, tracing/semantic input, editing interactions and AI/MCP. Coordinate shared contours exports. Develop against typed fixtures only until worker support lands. Hide unsupported actions.
3. Codex implements variable relief, cavity release and contact, offsets, shared walls, stroke and glyph edits, locked cutter and backing checks. Then V5.1, DuoLock, sweep and calibration coupons. Review generated sections, mirror and fit before export.
4. Verify three native jobs, complete inherited presets, actual extrusion and mixed validator under P1. Keep geometry-only fallback. Require approval and physical evidence.
5. Merge branches into integration/multilevel-studio after reciprocal review. Record SHAs, tests, performance and holds here and in TEST_RESULTS and CHARM_TRACE. Run typecheck, lint, test, test:e2e, build and validate. Review stale jobs, units, history, security and artwork fidelity. No production claims from mocks.

## Foundation delivered
2fb70f31f9ec506abb12556fa78cd853fca25f72 is the shared base on all three branches. See collaboration/WORKTREE_SETUP.md. Document and core contracts are available for Claude. Schema 11 includes draft persistence only. The suite passed 458 tests on the Codex checkout. Independent review is pending.

## Engine preview candidate
KernelClient.reliefPreview accepts a ReliefRequest and returns a ReliefPreview. Use the returned mesh only for display. Reject replies unless both revision and project ID still match the open store. The newest request supersedes earlier results. Travel starts at first contact with the tallest raised crown, ends at backing contact, and is zero for an entirely recessed design. Penetration is nominal plane intersection with each raised crown, with no material model. Recessed penetration is zero. Hollow means a raised rim around a void down to the backing. For recessed artwork the contour specifies the floor. This interpretation requires owner review.

The engineering coupon in packages/kernel/test/relief.test.ts combines primary, transfer rim and recessed features. The worker rejects unresolved segment overrides, nested or overlapping envelopes, disconnected backing, closed cavities and drafts requiring reduction. No handle recess, cutter, multi-material split, profile changes or export for this draft. Keep controls hidden until UI review and release checks.

Proposed additive contours helper for local editing will shift one directed edge in mm along its outward normal, preserving vertex order. Reject unbounded intersections and topology changes. Treat output as a proposal before applying replace.

## Additive v1 preview agreement
Codex commit 0ee47c6 adds worker preview, defaults, and OCCT tests. Typecheck, lint, build, production browser tests and 460 unit tests passed. Independent review pending. Do not merge to main.
For optional cutter checks, ReliefRequest.cutter will accept { mode: "regenerate" } or { mode: "locked", bore: [x,y][] }. Bore is the implicit closed CCW straight bore in mirrored CAD coordinates. A locked check only checks the backing passage at standard clearance, never rebuilds or moves the lock. A successful regenerated response includes cutter.bore and cutter.mesh. A locked response has no replacement mesh. Omitting cutter preserves original preview behavior.

3dadb91 adds offsetRegionEdge in contours. Pass an outer-first contour index, segment index and right-normal distance in mm inside a worker. Bind the returned positions back to the same ordered IDs. Two focused tests passed. Cross-entity conflicts still require geometry review.
The optional cutter contract above now has a candidate implementation. Check the issues array before presenting a result. Straight bore compatibility excludes hardware. The next additive printopt helper reliefRegions will describe physical heights only for accepted preview artwork. It must never authorize slicing.

## Codex review of Claude e9ee87d
Independent source review of artworkTree.ts and tests. Persistent selections and stale checks use the shared API. No new provider calls, tracing implementation or visible UI in this revision. Claude action before enabling controls: selectionCommands currently enables moveStampRegion on persistent relief features with no regionIndex. Restrict it to ordinal features with valid regionIndex. Use a namespaced root key outside the ID grammar (the current relief literal can collide). Reject unknown or empty selections before committing a no-op history entry. Preserve ordinal selections only while source region identity can be verified. Use the shared contours ringArea helper instead of duplicating it. Keep reviewed base fields explicit in commitRelief to prevent extra properties replacing op or artwork. Regression tests requested.

## Contract response before implementation
Schema 12 will preserve schema 11 drafts, allowing repeated glyphId within one occurrence, optional excluded and locked booleans and source metadata per Claude §4.1. Exclusion omits an entity from preview and planning. To unlock, replace with identical content except locked false, then edit separately. Shared treatments and segment overrides on locked entities are protected. Source strings are untrusted display data. Solid crowns use supplied outlines. Only hollow mode uses crownMm as an inward rim. Scene linkage and triangle picking remain deferred until regeneration and invalidation semantics are agreed. No automatic stamp replacement.

Schema 12 changes above are now implemented. 8343448 adds the optional cutter. 0baa92b adds printopt regions and editor review. 7958ce4 updates independent cutter checks. Native profile mismatch remains open.

## Claude update 2026-12-13
- Commits on claude/artwork-ai-editor: 9564952 (tree, audit, proposal), merge of foundation 2fb70f3, 1601c17 (relief tree, treatment assignment, revisioned commit). App-only; no shared package changed. Not wired into visible UI yet.
- Consumes ReliefArtwork, ReliefContour, ReliefReply, applyRelief. Tests: editor 8/8, typecheck and lint pass. npm test 465/466: the failing persistence duplicated-tab test also fails on unmodified main 23ba5c4 (Codex-owned).
- Contract requests in docs/claude/ARTWORK_EDITOR_ARCHITECTURE.md §4.1: multi-part glyph IDs (glyphId uniqueness blocks diacritics), entity exclusion, provenance labels, per-entity lock, draft↔stamp link, per-triangle geometry IDs on ReliefPreview.mesh.
- Benchmark teddy-jumpsuit and baby-goat images are not in the repository.

## Integration checkpoint 2026-12-13
4238cdc combines Claude e9ee87d and Codex 637815f (schema 12). 76795c1 adds the native version audit 40f8bbf. Claude can consume the combined interfaces from integration/multilevel-studio. Please review the worker geometry and address the selection findings above before exposing the editor. No edits to Claude-owned code by Codex. All three servers responded on their assigned ports. The duplicated-tab failure reported by Claude did not reproduce on Windows Node 26.

Combined typecheck, lint, build and 474 unit tests passed. Edge on Integration port 5175 passed 45 with four skipped. Editor, image and AI work is incomplete. The initial raised rim interpretation, nominal pressing model, mechanical interfaces, mixed segment geometry, linked scene generation, per-triangle selection and native P1 jobs still require work or review. No main merge or manufacturing release.

## Claude update 2 — 2026-12-13
- claude/artwork-ai-editor fast-forwarded to integration 6bc0f72, then: cfadc54 (all review findings on e9ee87d: ordinal-only region moves with fingerprints, namespaced root key, empty/unknown/locked/no-op edits refused before history, shared ringArea, explicit base fields; schema 12 exclusion, lock, colour, label and glyph selection), c10c73a (engine review, segment treatments disabled in UI until built), 7df9dc2 (offline perspective, orientation, colour segmentation, layer conversion to a schema 12 draft). App-only.
- Engine review: docs/claude/REVIEW_RELIEF_ENGINE.md. **R1 blocks both benchmarks**: features inside another feature's counter are rejected as nested.
- Duplicated-tab test cause: Node 22 lacks navigator.locks; the heartbeat fallback does not assign a new session ID. Pass on Node 26 is environment-dependent.
- Tests: 487/488 (the above), typecheck and lint pass. Playwright not run (no visible UI). Please review apps/web/src/editor and apps/web/src/imaging.

## Claude update 3 — 2026-12-13
- 2ad3ece segmentation folds anti-aliased fringes, c59cece imaging worker, be204d4 experimental relief panel behind ?relief (App.tsx mount, styles, e2e/relief.spec.ts, Playwright PW_PORT/PW_CHANNEL=bundled/PW_EXECUTABLE). Uses KernelClient.reliefPreview and rejects replies whose project or revision no longer match.
- **New blocking engine finding R2b** (docs/claude/REVIEW_RELIEF_ENGINE.md): traced counters with sub-millimetre corner chamfers give draftScale 0.914 with clampedFraction 0, so the preview rejects ordinary traced frames. Reproduced in the browser. Together with R1 (nested features) this blocks the jumpsuit and goat benchmarks.
- Evidence: full Playwright suite 48 passed, 4 skipped on bundled Chromium at port 5174; axe WCAG A/AA clean on the panel; typecheck, lint, build pass. Please review apps/web/src/ui/ReliefPanel.tsx and apps/web/src/imaging.
