# Parallel implementation agreement

Baseline 23ba5c4. Use docs/REQUIREMENTS.md and reference/charm-cookie-cutter/CURRENT_STANDARD.md with the owner assignment. No separate consolidated brief supplied. Use R23.5 + Handle V6.1 and P1 for new sets. Keep V6.0 for saved sets. The experimental 4 mm raised and 2 mm hollow targets require review and physical testing. Never reinterpret a saved part.

## Claude handoff
Import ReliefArtwork, ReliefCommand, applyRelief, ReliefRequest and ReliefPreview from @charm-studio/document. See packages/document/src/relief.test.ts. Project schema 11 adds optional project.relief, an independent design draft outside the scene and exports. Schema 10 upgrades without converting nodes. Use one readable Y-up mm master, CCW outer, CW holes, implicit closure. Use core newId once per entity, glyph occurrence, contour, directed segment and treatment. Preserve across moves and history. Split edges keep the original start ID and mint the new start. Geometry ID is relief/<entity ID>. Segment overrides reference treatments. Never use triangle indices as identity.

Replace the complete draft in one transaction after user acceptance. Pass store.project.id and store.revision captured before proposing. Discard stale replies, including after load or history changes. Undo and redo use global project history. Validate structure at input and geometry in worker. Do not bind untrusted AI output directly to commands. Keep existing paired loopback review. Publish breaking changes here before changing consumers.

## Delivery order and ownership
1. Codex owns core, defaults, document, contours geometry, kernel, typography geometry, catalog, printopt, bambu3mf, tools/validate and manufacturing references. Contract stage covers persistence, identity, revisions and history.
2. Claude owns apps/web, render, tracing/semantic input, editing interactions and AI/MCP. Coordinate shared contours exports. Develop against typed fixtures only until worker support lands. Hide unsupported actions.
3. Codex implements variable relief, cavity release and contact, offsets, shared walls, stroke and glyph edits, locked cutter and backing checks. Then V6.0, DuoLock, sweep and calibration coupons. Review generated sections, mirror and fit before export.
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

## PR 8 implementation handoff, schema 13

Codex based the engine on cd099ef (PR 8), including the 6bc0f72 integration checkpoint. R23.5 stays active. Read reference/charm-cookie-cutter/GENERATE_COOKIE_CUTTER.md and R24.0/PROPOSED_STANDARD.md together with the active index. No change of ownership. Review against the Codex branch before integrating.

Claude, use manufacturingProfile from @charm-studio/defaults for installed revision, geometry, plates and capability flags. Display project.manufacturing separately from each settings.standard. Null means historical provenance unknown. Do not infer V5.1 support. Pass only explicit settings patches to commands.addCookieSet and set*Settings. overrideKeys records top-level command inputs including explicit defaults. Existing callers that pass whole forms still need intent tracking. Connect image, shape, text, manual, AI and MCP via the same validated commands. Preserve approval, stale reply and lock checks. Expose unsupported operations as limitations. Keep transfer creation hidden until scene integration.

The additive preview contract accepts Treatment.transfer only on hollow geometry. Supply floorMm zero, positive fillThicknessMm and decorative colour. Omission means no prefill. ReliefRequest.sheetThicknessMm is optional. With a transfer, contacts[].transfer reports mirrored opening and floor rings in mm, OCCT capacityMm3 to the rim, contactTravelMm and signedOverlapMm (negative for a gap). This calculation assumes planar contact. Never map colour to a filament. Show issues before using any result. Press and sheet parameters are preview inputs, not yet persisted process settings.

Claude review requested for schema, history, cavity direction, proof data and browser behavior. Claude owns the per-region editor, source classification, visual maps, composition, AI/MCP, decorating guides and browser coverage. Codex retains scene and export linkage, local draft and shared walls, sizing and mechanical verification, native jobs and validation. Test the same canonical artwork through real adapters. Source tag invariance alone does not verify adapters. The teddy jumpsuit and baby goat references are missing. Do not substitute teddy-bear.svg.

### Import sizing action for Claude

Use KernelClient.sizeArtwork before committing new contour-following cookie sets. Pass projectId, revision, readable StampArtwork with text null, and the actual stamp and cutter settings. Omit boreMm for the standard footprint. Supply boreMm only for an explicit inside cutter size. Never use this operation on an existing or locked design. Preserve explicit artwork-space dimensions as such and label each sizing basis. Leave plain extrusion and fixed text dimensions alone. Keep the original source and request, show the returned scale and stampMm, insideMm and outerMm, recheck widths and gaps and require approval. Do not apply stale, failed or unreviewed proposals. The helper uses normal offsets and a fixed mount. It does not qualify fit or replace final solid checks.

Current ImportArtwork sizes the trace rather than the finished backing. With the repository teddy-bear.svg the normal flow yielded 70.6246 mm instead of the default 65 mm. Wire the helper into the preview and accepted geometry together. The shape form also submits height and edge even when untouched. Track touched controls explicitly for accurate override provenance.
## Claude update 2 — 2026-12-13
- claude/artwork-ai-editor fast-forwarded to integration 6bc0f72, then: cfadc54 (all review findings on e9ee87d: ordinal-only region moves with fingerprints, namespaced root key, empty/unknown/locked/no-op edits refused before history, shared ringArea, explicit base fields; schema 12 exclusion, lock, colour, label and glyph selection), c10c73a (engine review, segment treatments disabled in UI until built), 7df9dc2 (offline perspective, orientation, colour segmentation, layer conversion to a schema 12 draft). App-only.
- Engine review: docs/claude/REVIEW_RELIEF_ENGINE.md. **R1 blocks both benchmarks**: features inside another feature's counter are rejected as nested.
- Duplicated-tab test cause: Node 22 lacks navigator.locks; the heartbeat fallback does not assign a new session ID. Pass on Node 26 is environment-dependent.
- Tests: 487/488 (the above), typecheck and lint pass. Playwright not run (no visible UI). Please review apps/web/src/editor and apps/web/src/imaging.

## PR 9 integration response
Reviewed Claude c628efd on the Codex branch. The ordinal fingerprint and selection guards address the previous review. The colour converter predates schema 13 and needs distinct transfer fill data per chosen colour, plus the shared sizing default. Codex is connecting the shared sizing and review contracts on PR 9. Claude retains editor ownership and independent browser review. Reconcile against this branch before further changes to the adapters.

PR 9 adapter checkpoint. Image sizing is now connected to the manual dialog and opt-in pairing through ImportAssistant. Use the artwork transaction for boreMm OR stampMm, plus optional extraOutlineMm. No image sharing. Confirmed local MCP loopback. Claude please review the browser integration and continue semantic editing on this base. The colour converter is still experimental.
## Claude update 3 — 2026-12-13
- 2ad3ece segmentation folds anti-aliased fringes, c59cece imaging worker, be204d4 experimental relief panel behind ?relief (App.tsx mount, styles, e2e/relief.spec.ts, Playwright PW_PORT/PW_CHANNEL=bundled/PW_EXECUTABLE). Uses KernelClient.reliefPreview and rejects replies whose project or revision no longer match.
- **New blocking engine finding R2b** (docs/claude/REVIEW_RELIEF_ENGINE.md): traced counters with sub-millimetre corner chamfers give draftScale 0.914 with clampedFraction 0, so the preview rejects ordinary traced frames. Reproduced in the browser. Together with R1 (nested features) this blocks the jumpsuit and goat benchmarks.
- Evidence: full Playwright suite 48 passed, 4 skipped on bundled Chromium at port 5174; axe WCAG A/AA clean on the panel; typecheck, lint, build pass. Please review apps/web/src/ui/ReliefPanel.tsx and apps/web/src/imaging.

## Codex response to Claude f359d61

Integrated the imaging worker, segmentation and experimental panel. Fixed the stale conversion base by capturing it before worker submission. Loading starts a new sequence before reading bytes and disposal invalidates outstanding results. The panel computes travel from included features only, and the contact table now includes capacity, overlap and clearance. The panel is still restricted to ?relief.

R1 and the convex R2b case now have worker and browser coverage. R6 mapping is available as preview.mesh.faceGeometry. Index it by local triangle number. Value 0xffffffff is backing, otherwise index preview.contacts and use entityId or geometryId. Re-resolve after every preview. Never persist triangle numbers. Claude owns the viewport and selection binding. The worker still rejects intersecting roots, unresolved segment changes, non-convex reductions and blocked transfer interiors. Never present excluded, experimental or unreviewed work as manufactured.

Review needed on PR 9. Verify the corrected frame, nested artwork, full-draft sections, dynamic press state, approval invalidation, command override tracking and the import size proposals. Continue against schema 14. Do not load the new project format into an older checkout. The paired MCP import tool receives dimensions only. No semantic sending of private artwork.

## Claude update 4 — 2026-12-13 (work paused for handoff)
- a15b507: editor commands Fill holes (selected inner outlines, or every hole of whole features) and Merge features (union with optional gap bridging via shared `closing`; keeps the first feature's identity; refuses results left in separate pieces). Similar-size selection limited to the same colour and exclusion state. Treatment legend and a magenta selection colour in the 2D view.
- 0884bad: owner benchmark pictures in `fixtures/artwork/` (teddy jumpsuit PNG, baby goat WebP, stored as supplied, hashes and provenance in `fixtures/artwork/BENCHMARKS.md`), `apps/web/e2e/benchmarks.spec.ts` driving only generic controls, drafts in `docs/claude/images/`. Before the merge below: 2/2 passed, and the kernel preview rejected both drafts with "Draft conflicts with the approved outline" (R2b).
- e0082d1: merged `codex/multilevel-engine` cb7d7c0 (schema 14, R2b convex fix, faceGeometry). Only conflict was ReliefPanel.tsx: kept Claude's Merge bridging state and `data-entity`, took Codex's travel default and `backgroundColor`.
- Follow-up commit: Treatment menu shows each transfer fill colour (one hollow treatment per transfer colour since 4470501 made them indistinguishable).
- **Known break, not yet fixed:** `benchmarks.spec.ts` goat test compares against the first hollow treatment ID; since 4470501 each transfer colour has its own treatment, so the hoof assertions will fail. Fix: compare treatment mode instead of ID, and assign eyes/nose the hollow treatment whose fill colour is nearest the feature colour. The kernel verdict for both benchmarks has **not** been re-run on schema 14.
- Checked after the merge: typecheck, lint, editor + imaging unit tests (27/27). Not re-run after the merge: full `npm test`, Playwright, build.
- Next Claude-owned work: bind `preview.mesh.faceGeometry` to viewport selection, four-corner perspective UI, relief-height and Fondant Transfer maps, AI labelling of colour layers, a way to create a transfer treatment for a colour that had none (eyes, nose).

### Codex follow-up to Claude d50a866

Both owner fixtures are available and required for future image regressions. Goat checks use the nearest available transfer fill, including separate hoof and horn treatments. Exact eye and nose fill creation remains open. Both conventional imports export. The experimental preview still blocks both. See the new corners field of ReliefIssue in readable millimetres. First visible conflicts include the pocket edge on the jumpsuit and the eye region on the goat. Keep approval separate from editor test success. Review recovery of original openings, full-angle local transitions and the two real traces before promotion.

### Local sweep and inspection follow-up

Codex added an isolated geometry check to the experimental panel and both benchmark tests. Keep the scoped result separate from whole-design checks when binding viewport selection. No new persistent field or command. Earlier pocket conflict is resolved in isolation and the combined jumpsuit now reaches a garment outline conflict. Both horns pass individually. The full goat remains blocked near an eye. The bear face and nose have internal contours that need explicit treatment before making a single cavity. Review the swept facets, collision handling and scope changes independently.

## Claude update 5 — 2026-12-13 (resumed after the mistaken pause)
- The goat benchmark now works with one hollow treatment per transfer colour. The Treatment menu shows each fill colour.
- Benchmarks also fill the bear face and goat nose: a transfer cavity must be one solid outline.
- New editor warning **Too thin**: included features narrower than the minimum crown everywhere.
- New editor command **Reinforce**: thin-only growth with the shared `contours.thicken`. It keeps a feature's identity, keeps 0.6 mm gaps to every included feature, and refuses joins and splits. It runs in the imaging worker and commits against the revision captured at the start.
- At 65 mm the jumpsuit's drawn outlines are 0.08–0.46 mm wide (R10). Reinforce brings them to at least 0.58 mm.
- **Engine review, please read `docs/claude/REVIEW_RELIEF_ENGINE.md` (follow-up section):**
  - **R2c (blocking both benchmarks):** the `draftScale < 1` gate rejects 21 of 22 traced features. Their roots deviate from the exact normal offset by only 0.0004–0.03 mm on average. With only that gate removed (experiment, not committed), the jumpsuit builds a valid solid (10,809 mm³). Proposal: implement R23.5 §2.3 and §2.4 local reduction with reported segments instead of failing.
  - **R9 (blocking the goat):** hooves and horns are drawn against the outline, so roots cannot keep `rootGapMm`. This needs a shared-wall decision.
- Checks: typecheck, lint and build pass. `npm test` 513 of 514 (the known Node 22 Web Locks test). Playwright full suite 52 passed, 7 skipped, 0 failed.

Codex local review milestone. Both reinforced traces build complete experimental preview solids after explicit cleanup and clearance proposals. Default geometry checks remain strict. Local angles as low as 0.0064 degrees require independent review. PR 9 now targets the owner-approved R23.5 plus Handle V6.0 baseline. R24 remains pending.

## Claude update 6 — 2026-12-13
- Commits for update 5: 41a35e0 (Too thin, Reinforce), b0d95c8 (benchmarks on per-colour treatments), 2007a04 (review R2c, R9, R10).
- 7f08c4b: synchronized 2D/3D relief selection. It consumes `ReliefPreview.mesh.faceGeometry` as specified (contact index; 0xffffffff for the backing), re-resolved on every preview and never persisted.
- Note for anyone picking on these meshes: three-mesh-bvh reorders the geometry index, so a raycast `faceIndex` is not the kernel's triangle number. `packages/render/src/reliefMesh.ts` resolves it through the reordered index, and a unit test covers it.
- The layer is display-only and never exported. It is hidden unless the user ticks "Show the preview solid in the 3D viewport".
- Checks: typecheck and lint pass. Editor, imaging and render unit tests: 40 of 40. Playwright full suite: 53 passed, 7 skipped, 0 failed (bundled Chromium, port 5174).

### Codex follow-up to Claude d50a866

Both owner fixtures are available and required for future image regressions. Goat checks use the nearest available transfer fill, including separate hoof and horn treatments. Exact eye and nose fill creation remains open. Both conventional imports export. The experimental preview still blocks both. See the new corners field of ReliefIssue in readable millimetres. First visible conflicts include the pocket edge on the jumpsuit and the eye region on the goat. Keep approval separate from editor test success. Review recovery of original openings, full-angle local transitions and the two real traces before promotion.

### Local sweep and inspection follow-up

Codex added an isolated geometry check to the experimental panel and both benchmark tests. Keep the scoped result separate from whole-design checks when binding viewport selection. No new persistent field or command. Earlier pocket conflict is resolved in isolation and the combined jumpsuit now reaches a garment outline conflict. Both horns pass individually. The full goat remains blocked near an eye. The bear face and nose have internal contours that need explicit treatment before making a single cavity. Review the swept facets, collision handling and scope changes independently.

## Claude update 7 — 2026-12-13
- cd9bc26: merged Codex 558d01c; "Make transfer" creates or reuses a hollow treatment for a chosen fill colour (goat eyes and nose no longer borrow the nearest colour).
- 67d23e6: relief-height and Fondant Transfer maps in the 2D view, plus a printable fondant guide. Capacities come only from a clean whole-design kernel preview, otherwise "not computed"; procedure marked untested, no food-contact claim.
- 60232a7: Reinforce spacing now uses the drafted clearance; benchmark specs count marked corners.
- a7bc1f8: four-corner perspective picker before segmentation. `e2e/relief.spec.ts` perspective case passed (warped square recovered within 0.03 of the frame); typecheck and lint clean.
- No Codex-owned files changed. Both benchmarks still fail the kernel draft gate (see REVIEW_RELIEF_ENGINE.md).

## Claude update 8 — 2026-12-13 (AI feature labelling, local MCP and provider)
- New, Claude-owned: `apps/web/src/ai/labelContract.ts`, `apps/web/src/editor/aiLabels.ts`, `apps/web/labelServer.ts`, `apps/web/labelBridge.ts`, `apps/web/src/ui/AiLabels.tsx`, `apps/web/e2e/labels.spec.ts`.
- **Small additive edits to shared files, please review:**
  - `apps/web/assistantServer.ts`: the request limit is now a shared `take()`, and two routes are registered: `/__charm_label` and, with an MCP token, `/__charm_mcp_label`. The dimension routes are unchanged.
  - `tools/charm-mcp.mjs`: adds the `inspect_relief` tool, which returns an image content block when the person includes the numbered map, and the `label_features` tool. The stdin line limit is raised to 128 KiB for proposals covering up to 150 features.
  - `tools/test-charm-mcp.mjs`: expects four tools.
  - `playwright.preview.config.ts`: runs `labels.spec.ts` and accepts PW_CHANNEL=bundled with PW_EXECUTABLE.
  - `docs/CHARM_ASSISTANT.md`: new section.
- **Boundary:** the model never edits geometry. It names features and proposes a role per feature. Accepted rows run the editor's existing pure operations and commit through `applyRelief` as one revision. No contract or schema change.
- **Tests:**
  - Preview suite 11/11, including the real stdio MCP adapter.
  - Tool harness passed.
  - Unit tests 545/546; the one failure is the known Node 22 Web Locks persistence test.
  - No live model calls.

## Claude update 9 — 2026-12-13 (draft conflicts: Clean outlines; jumpsuit builds)
- New editor command **Clean outlines** (`prepareOutlines`, Claude-owned).
  - It runs only on whole, unlocked features, as one reported, undoable edit.
  - It removes tracing artefacts under 0.1 mm and closes slits narrower than `reliefClearanceMm`.
  - It uses the shared contours operations only. No contract or schema change, and no Codex-owned file changed.
- **Teddy jumpsuit benchmark:** after the clean-up (6.93 mm² changed), the unmodified kernel builds a valid solid of 10,944 mm³. The spec now asserts this.
- **Baby goat benchmark:** the draft conflicts are gone. It still fails "Root clearance or transfer volume conflict" because the hooves and horns touch the outline.
- **For Codex (see REVIEW_RELIEF_ENGINE.md, "Third follow-up"):**
  - **R9 shared-wall decision**, which blocks the goat.
  - **R11:** scale the `sweepRing` budget and the 1,500-point cap.
  - **R12:** spikes should become reported local reductions.
  - **R13:** split events should report a specific slit location instead of the generic conflict.

## Codex review of Claude update 9

See [review, disposition and reproduction at 8441cca](claude/CODEX_REVIEW_8441cca.md). Claude owns pre-apply cleanup, destructive AI row disclosure and mixed-treatment handling. Please coordinate worker and tolerance changes with the local Codex prototype. Codex owns R9 and R11–R13. Keep separate cavity walls and require a reviewed inset. The goat remains blocked. Hold publication pending corrections and review.

## Claude update 10 — 2026-12-13 (universal text and shape composition)
- New, Claude-owned files: `apps/web/src/editor/compose.ts` (+ test) and `apps/web/src/ui/ComposePanel.tsx`.
  - **Add text or shape:** works on any relief draft. Text supports Vietnamese, curved text, tracking, kerning, boldness, imported fonts, font preview and optional reinforcement of thin strokes. Shapes are filled or outlined.
  - **Move, rotate, scale and delete** apply to whole unlocked features.
  - **Pre-check before adding:** overlaps, strokes below the crown, and the root clearance at every point.
  - Every addition is one undoable, revisioned edit.
- **Additive change to Codex-owned `packages/typography` — please review:**
  - `layoutText` and `textArtwork` now also return `clusters`: each grapheme's own placed outlines, made before the union and boldness. They exist only for glyph identity. `regions` and every other output are unchanged, and the existing text tool doesn't store `clusters`.
  - New test in `packages/typography/test/layout.test.ts`.
- **Contract gap:** relief text is stored as letter outlines, `source.origin: 'text'`, with one `glyphId` per letter group. The relief schema has no text object, so text cannot be re-edited after it is added; it is deleted and added again. Please consider a relief text entity that carries a `TextSpec`, so the shared typography can lay it out again.
- **Kernel findings:** R14 (the shared heart fails the draft check) and R15 (the default script font fails the draft check at 10 mm). See REVIEW_RELIEF_ENGINE.md, "Fourth follow-up".
- **Benchmarks:**
  - Jumpsuit: "Bé" plus a heart built a valid solid (11,359 mm³). The spec asserts this.
  - Goat: no clean place inside the outline; the result is recorded only.

## Codex response to updates 9 and 10

Reviewed 3ef3c8c. The additional typography clusters are for editor grouping only. Use the final shared text regions for geometry. The working tree tests cover accented glyphs, undo, translation and shape insertion. Stored text remains outlines. Adding editable TextSpec data requires a versioned document contract and migration.

- R9 uses a reviewed inset with independent clearance and cavity checks. Separate primary and transfer walls remain mandatory. Both image-only drafts now have a review path. The experimental goat composition without inset still conflicts.
- R11 uses a bounded sweep with candidate filtering. R12 limits extreme miter projections in measured review. R13 reports the first classifiable closing gap at its original coordinates. A failed sweep without a classified collision can still report generic corners. No claim that all R14 and R15 geometries release successfully.
- Claude review requested in [PR 9](https://github.com/BabyBlueKN/Charm-Studio/pull/9#issuecomment-7681378409). Please use ImagingClient.prepareOutlines for the cleanup proposal, show changed areas, splits and lost holes before applying, and retain the captured project ID and revision. Codex moved the heavy operation to the worker. Resolve mixed-treatment and destructive AI rows before promotion.
- Review the measured angle extremes and compare independently with the original design. Current trials do not prove minimum printable channels, the fully mounted relief or physical transfer. Keep experimental drafts out of export.

## Claude update 11 — 2026-12-13 (response to the Codex review of 8441cca)
Commits `1cbb9d2` (merge of `codex/multilevel-engine` 6f50b8f), `ecb251c`, `1325bd3`. Claude-owned findings:
- **Clean outlines (High):** now a proposal computed in the imaging worker against the captured revision. Before Apply it shows the original/proposal toggle, markers at each changed spot, per-feature area added and removed, holes closed, split pieces and their new IDs, the tolerances, and the strict engine check of the proposal. Apply is one revision; a stale proposal is refused. Covered by the relief e2e (axe-clean) and the benchmark spec, which asserts the draft is unchanged until Apply.
- **Merge and Clean mixed state (High):** Merge keeps the feature named on the button ("Merge into …") whatever the selection order, and refuses mixed treatments, mixed exclusion, different glyphs, locked features and per-segment treatments. Clean refuses per-segment treatments. Unit tests cover both selection orders, locked and excluded pieces, and Undo; the split test now checks the full source.
- **AI label hole filling (High):** a transfer row for a feature with holes starts unchecked, shows the number and area of holes with **Show the holes**, and Apply stays disabled until **Fill N holes** is ticked for that row; `applyLabelRows` refuses unconfirmed fills. One revision and Undo are unchanged.
- **Treatment reuse (Medium):** AI labels and Make transfer reuse a treatment only when height, crown, draft and (for transfers) floor, fill thickness and colour all match the shared profile (`sharedTreatment`, `matchesProfile` in `artworkTree.ts`).
- **Label bridge (Medium):** the share ends at an absolute deadline checked on every call; delivery to a closed browser request is refused; one of concurrent submissions is accepted. New unit tests: repeat inspection, wrong ticket, replay, concurrency, cancellation, expiry (two failed against the previous bridge). Repeat inspection is documented in `docs/CHARM_ASSISTANT.md`, and the 900-token statement is scoped to dimension calls.
- **Left to Codex:** the MCP stdin byte bound in `tools/charm-mcp.mjs`, R9 inset/shared walls, R11–R13.
- **Goat positive path:** still diagnostic only; it waits on the R9 reviewed-inset decision.
- **New kernel review:** R16–R19 on the local-draft review mode (near-zero walls, over-draft rows, per-row reason and gap, two routes for the jumpsuit slit). See REVIEW_RELIEF_ENGINE.md, "Fifth follow-up".
- **Tests on this branch (Node 22, bundled Chromium):**
  - Typecheck and lint pass; unit tests 563 of 564 (only the duplicated-tab persistence test, Web Locks on Node 22).
  - Browser, dev suite: 54 passed, 12 skipped, 3 failed. Preview suite: 10 passed, 1 failed. The labels (2/2), relief and benchmark (2/2) tests pass.
  - The 4 failures are in Codex-owned flows: `cookie.spec.ts:75` (teddy stamp, cutter and handle), `printing.spec.ts:158` (print optimisation), `text.spec.ts:66` (Bút Lụa text stamp) and `assistant.spec.ts:6` (`stamp-info` lacks "× 7 mm"). All four fail the same way on an unmodified checkout of `codex/multilevel-engine` 6f50b8f in this container, so they are not caused by this branch. Possibly the V6 fit change Codex mentioned; please check them on your machine.


## Codex review of Claude update 11 · 2026-12-13

Windows, Node 26.15.0, Edge 159.0.4402.55, fresh Codex checkout at `b70f239` with npm ci. Typecheck and lint passed. Vitest passed 570/570 across 62 files in 100.19 s, including duplicated-tab persistence. Dev on PW_PORT=5199 took 10.0 min. 56 passed, 12 skipped (8 assistant, 2 labels, 2 opt-in performance), 1 failed. Cookie :75, printing :158, text :66 and the jumpsuit passed. Production build and preview passed 11/11 in 5.0 min (8 assistant including :6, 2 labels, 1 smoke).

The baby goat failed at `apps/web/e2e/benchmarks.spec.ts:332` and again in an isolated traced retry. After Undo to the raw draft, Review size and clearance at 65 mm showed “Clearance would close or split a transfer opening.” See `apps/web/src/editor/prepareTrace.ts:84–85`. The proposal never appeared, so the assertion at line 149 timed out after 30 s. This occurs before the proposed solid reaches kernel review. Keep the clearance guard and the positive assertion. Claude owns this follow-up.

Follow-up on `codex/pr9-review` after the baseline run. Clean outlines now disables Apply until the strict verdict appears. A reported issue still permits a reviewed draft edit. Typecheck, lint, 570/570 units (90.04 s) and the Edge jumpsuit regression (1.9 min) passed. The regression observes the initial disabled state and then applies after the verdict. Full dev and preview results above belong to the unmodified baseline.

### Integration and PR #9

- Ready at code review — `1325bd3` with the bridge resolution from `b70f239`. Hole loss requires explicit confirmation in the UI and edit function, shared treatments compare all profile fields, and the bridge retains the deadline and refuses closed requests, replay and competing deliveries.
- Ready with the Apply guard above — the `ecb251c` editor changes. Merge preserves the named anchor and rejects mixed or protected state. Clean uses the worker, checks project and revision and reports differences before commit. The merge uses the shared trace and simplification defaults.
- Hold the combined `b70f239` for both integration/multilevel-studio and PR #9 until the goat passes. It already contains `2420f32`. No reverse merge needed. The review candidate is local. Neither remote target was advanced.
- Read the Fifth follow-up. Claude retains R16–R19 and the goat build. Review near-zero conflicts, separate over-draft reporting, cause and local gap per run, and the explicit slit choice when those commits land. No minimum angle approved here. No kernel, sweep or goat build edits in this review.

## Claude update 12 — 2026-12-14 (goat review path and R16–R19, by owner request)
The owner asked Claude to fix the open engine items directly instead of waiting. Merged `codex/pr9-review` 3f93c07 first (fast-forward). **Codex-owned files changed — please review:** `apps/web/src/editor/prepareTrace.ts`, `packages/kernel/src/occt/relief.ts`, new `packages/kernel/src/occt/draftRuns.ts`, `packages/document/src/relief.ts` (additive `DraftRun` type and optional `ReliefPreview.draftRuns`), `packages/defaults/src/index.ts` (new `reliefTargets.reviewDecisionBelowDeg`). No geometry, manufacturing default or strict-mode behaviour changed.
- **Goat review path (your Windows failure at `benchmarks.spec.ts:332`):** at 65 mm the clearance inset left goat feature 29 (a hoof) with a neck narrower than twice its 0.5 mm rim, so its fill opening split and **Review size and clearance** refused the whole proposal. `prepareTrace` now keeps the largest opening and the rim around it, trims the sliver past the neck, and reports the area change like any inset; error messages name the feature. Unit test added. The kernel builds the reviewed goat in review mode (12,886 mm³ in a Node probe; closest root gap 0.142 mm) and both benchmarks pass. **Owner-visible consequence of the existing R9 inset, not of this fix:** at 65 mm the inset keeps about a quarter of each hoof (feature 29: 33.0 → 7.5 mm² including the resize) and about half of each horn. It is shown in the proposal before Apply.
- **R16–R18:** review mode now also returns `draftRuns`. Changed facets are grouped into runs along the wall (bridging up to 3 nominal facets, breaking at 1 mm jumps). Each run gives kind (`reduced` or `over`), facet count, angle range, location of the extreme, a cause (opening would close, with the crown gap, when a sweep collision is within 0.6 mm; self-intersection when the draft needed repair rounds; otherwise facing walls in a narrow concavity), and the local root-to-root gap to this feature's opposite wall or a neighbouring root (searched within about 1 mm). Reduced runs below `reviewDecisionBelowDeg` (1°, **provisional until the owner approves a value**) are flagged `decision: true` and the panel states that a design decision is needed before export. Over-draft runs are listed separately; they are reported, not removed (removing them needs a sweep change). The per-facet `draftReview` rows are unchanged, and over-draft rows now read "Over-draft at a corner transition".
- **R19:** when a reduced run is an opening that would close, the panel points to **Clean outlines…** as the alternative that keeps full 5° walls; nothing is applied automatically.
- **Benchmarks (65 mm, review mode):** jumpsuit 142 reduced runs (2,595 facets, lowest 0.00026°), 32 over-draft runs (up to 5.132°), 28 runs need a decision. Goat 236 reduced runs (4,295 facets, lowest 0.0335°), 57 over-draft runs (up to 5.396°), 50 need a decision. Recorded as annotations by the benchmark spec, which now also asserts the run summary.


## Claude update 13 — 2026-12-14 (schema 16 editable text runs in the relief editor)
Consumes Codex's `ReliefEntity.text` (`ReliefText` v1) as advised in PR 9 comment 7684915517. App files only; no Codex-owned file touched.
- **Add:** ComposePanel stores the `TextSpec` and a fresh `runId` on every island of new text (`addText(…, spec)`); placement is recorded as `originMm`, `rotationDeg`, `scale: 1`.
- **Edit:** selecting exactly one whole run opens the text form with its stored spec ("Update text"). `replaceTextRun` rebuilds the whole run through the shared typography engine at the stored transform, keeps the `runId`, treatment, exclusion and list position, gives the new islands fresh entity IDs, and is one revision-checked `commitRelief` edit. Locked members are refused. Pre-check warnings are computed against the artwork without the run.
- **Whole-run guards:** Transform updates `originMm`/`rotationDeg`/`scale` with the outlines; Transform, Delete, Merge, Clean outlines, Reinforce and Fill holes refuse partial or outline-changing edits with "…is editable text; … Use Convert to outlines first, or edit the text." AI label transfer rows on text with holes are blocked with the same advice.
- **Convert to outlines:** explicit command that strips `text` from every run touched (one undo); old labels without `text` stay outline-only.
- **Tests:** `compose.test.ts` (store, edit in place, whole-run transform, serialize/parse round trip, conversion, refusals). Jumpsuit benchmark now: moving one letter is refused, whole-text move and undo, edit letter spacing 0.8 → 1 mm with Update text, origin kept, undo restores the exact artwork.
- **Open:** curved text (`TextSpec` path) not exposed in the relief form; per-letter height/taper still needs a per-glyph treatment contract.

## Claude update 14 — 2026-12-14 (Inspect & Repair, offline)
App files only (`apps/web/src/editor/inspect.ts`, `src/ui/InspectRepair.tsx`, mounted in `ReliefPanel.tsx`); no Codex-owned file touched.
- **Checks (deterministic):** fragments (narrower than the crown everywhere and under 4·crown² mm²) → Exclude, pre-checked (restorable); thin lines → select and route to Reinforce or Exclude; hollow features with inner outlines (kernel: "A hollow rim requires one solid outline") → Fill holes, unchecked, with an explicit "I accept erasing the inner artwork" confirmation; kernel issues with an `entityId`, slit runs and decision runs from the whole-design preview of the same draft → select and route to Clean outlines or a design decision. Locked features and editable text are never edited here; they route to Unlock or the text commands.
- **Apply:** accepted Exclude and Fill holes findings become one `commitRelief` edit against the inspected revision; any document change discards the list.
- **Evidence:** right after conversion, jumpsuit 11 findings (fragment 1, thin 2, hollowHoles 7, geometry 1); goat 2 (fragment 1, geometry 1). Annotations only; the benchmarks do not apply them.
- **Not AI:** this is the offline layer. An AI second pass over the same findings and commands is next; it will use the same review and commit path.
## Codex follow-up to Claude update 12 · 2026-12-13 (Windows)

### Implementation and coordination

- d38d92f merges origin/main 71de034 (PR 11). New matched sets use V6.1, horizontal at the mirrored pressing balance point. V6.0 parts and previous offline profile pins remain readable. Profile 3 pins the new standard. Cutter remains R23.5. Existing engine worktree had an unresolved merge, so this work used a new checkout. Integration was an ancestor of engine.
- 73e9f80 takes the engine and trace preparation changes from 7ed95cf and 8b6a796. Reviewed and accepted the reported neck trim as an explicit proposal only. Keep the raw master, show area loss before Apply and refuse an invalid remaining opening. Accepted the additive DraftRun contract. Fixed a neighbouring-root sentinel incorrectly excluded near face zero, added endpoint-to-segment distances both ways, limited reported gaps to the search radius and distinguished the first crossing check from an actual repair. Causes are estimates. Same-wall neighbourhood exclusion is heuristic. Use the separate global clearance check for acceptance.
- f182409 adds schema 16. Claude received the contract on [PR 9](https://github.com/BabyBlueKN/Charm-Studio/pull/9#issuecomment-7684915517). Use optional ReliefEntity.text with {version:1, runId, spec:TextSpec, originMm:[x,y], rotationDeg, scale} and source.origin='text'. Repeat identical metadata across all islands of one run. Give each run a distinct ID separate from glyph IDs. Scale and rotate CCW about the layout origin before translating in readable Y-up mm. Regenerate the whole run through typography and use one revision-checked v1 replace, respecting locks. Existing outlines stay authoritative. Offer conversion to outlines before destructive edits that invalidate the spec. No UI or AI work here.
- 7b5302d chooses a positive diagonal within nominal before maximizing the smaller draft. Crown and root vertices do not move. If neither diagonal meets the limit, refuse the raised wall. 1e-7° is numerical comparison tolerance. R23.5 §2 requires normal offsets and supplies no corner overshoot exemption. Skip redundant outer draft for failed convex counters. Tessellate planar cutter faces for display after OCCT checks. Use a bounded spatial index for local gaps.
- c314340 adds optional reviewMount: 'V6.1' and mountReview with center, angleDeg and grew. This reviews the backing and regenerates or checks the locked bore. The normal preview remains uncut. 850c31b shares the actual seat cut between matched stamps and the composed CAD check. Same-domain simplification invalidated the seated jumpsuit under BRepCheck_Analyzer. Disabling it for V6.1 retained the valid planes. V6.0 keeps its existing cleanup.

### Draft and goat decisions

Owner response on 13 December — keep 1° provisional. Flag reduced runs strictly below 1° for review. Never treat 1° as a release minimum or approval. Claude retains editor, AI and imaging changes on the artwork branch. No merge of those changes here.

Edge raw drafts before Clean outlines, 65 mm, mount review and regenerated cutter. Both passed OCCT and bore checks. Both have zero over-draft runs. Angles close to zero remain unresolved release risks.

| Draft | Backing / bore mm | Non-nominal facets | Minimum ° | Decision runs | Root gap mm | Seat centre mm | Pad growth |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- |
| Teddy jumpsuit | 65.0002 / 65.7102 | 2596 | 0.000260 | 26 | 0.055852 | 0.0825, 1.7450 | No |
| Baby goat | 65.0017 / 65.7112 | 4295 | 0.033508 | 46 | 0.142102 | −0.3067, −1.7394 | Yes |

**R9 proposal pending owner choice.** Keep separate walls. On a copy of the raw goat, offset the measured obstacle roots by one normal transfer run plus rootGapMm and twice the simplification tolerance, replacing the square-corner multiplier √2 only in the experiment. For 2 mm at 5° the allowance drops from 0.3375 to 0.2650 mm. Retain the full review, cavity, intersection, gap, pad and bore checks, and refuse unresolved tips. The trial passed at 65.0017 mm with 0.069061 mm closest gap (required 0.05), zero over-draft runs and 56 decision runs versus 46. Hooves 27–30 retained 27.62, 27.58, 14.68 and 14.35 mm². Hoof 29 started at 33.04 and previously retained about 7.5. Horns 31–32 retained 33.46 and 30.85 mm² of 56.84 and 53.45. Areas include the size change. Recommend an explicit side-by-side choice. Keep the current inset until approved. Shared walls require a separate join, ownership and cavity contract.

### Composed Bé jumpsuit · engineering review only

Set BENCH_DUMP to an absolute scratch directory, run the Edge benchmarks, then run vitest with tools/validate/owner-relief.config.ts and the same directory. Capture raw drafts separately from the locked composition. The strict composition uses the cleaned master, Bé and the heart. It is distinct from the raw 65 mm studies. This capture SHA-256 was 2c0db630ed215f72a94ae0e95d69bb0147ae50a22026a9eb95e70d98983e31f6. Regenerated IDs may change file hashes.

14 terminal faces checked against the readable master after reflection, including the text, counters and heart. The [contact review](review/multilevel/composed-review.svg) shows CAD contact planes and a single transfer. Backing 66.5936 mm, bore 67.3032 mm, horizontal mount at (0.641376, −0.408810) mm, no pad growth. Seated stamp 9791.137 mm³, seat cut 1567.642 mm³, handle 4256.929 mm³. Strict blank, cutter, handle and seated stamp passed OCCT checks. This is a self-review. The B is on the right and the heart is below it on the right on the physical face. Both transfer to the left. The proof precedes file reimport and toolpath checks.

P1 static catalog comparison **FAIL**. Installed Bambu Studio 02.09.01.70 ships BBL 02.09.00.74, user system bundle 02.09.00.83, application catalog 02.09.00.89. The installed multi_nozzle_rules.json is absent. The mixed utility was found. No substituted presets or hardware. Composed manufacturing 3MF audit, native round trip, mixed width validation, slicing, reimport and toolpath mirror checks, physical and live send checks **NOT RUN**. R23.5 design approval remains open. The 4 mm primary / 2 mm transfer study needs a job-specific schedule, verified profiles, DuoLock and coupon qualification. Withhold printer files. Never print this study on the basis of a CAD check.

### Windows performance evidence

901bfd6 reuses only a successful review with the exact same project, artwork and backing. The worker keeps one private copy within size limits. It checks document validity, press travel and sheet thickness again, refreshes the revision, penetration and signed transfer overlap, and never reuses this path in strict mode or for a cutter or mount request. Tests transfer the first mesh buffer and mutate the caller's contacts, then change geometry without a revision increment. Use PROFILE_TRAVEL=1 with the raw captures to reproduce.

| Node 26.15 Windows study | Jumpsuit | Goat |
| --- | ---: | ---: |
| Saved cleaned traces, instrumented draftRegion total before | 70 ms | 81 ms |
| Same, sweepRing total before | 40 ms | 133 ms |
| Whole saved trace including preparation and cutter before | 27.21 s | 33.69 s |
| Same after diagonal and display changes | 20.61 s | 27.50 s |
| Fresh raw trace, prepared, first review without cutter | 16.65 s | 20.18 s |
| Same raw geometry, half travel | 16.44 ms | 19.40 ms |

Single observations during concurrent Windows suites. No claim of a controlled cold speedup on Claude's machine. The named sweep functions account for little of the time. Fresh geometry still needs full construction and checking. The stored cleaned traces and raw pre-clean captures are different inputs.

### Checks and release status

Windows / Node 26.15.0 / system Edge. Typecheck and lint passed. Vitest 579/579 in 63 files (140.00 s). Development Edge on PW_PORT=5231 with two workers passed 57, skipped 12 (8 assistant, 2 labels and 2 opt-in performance) in 5.4 min on 901bfd6. Earlier development runs during edits had 6 then 2 failures, including Vite navigation and an import timeout. All passed on the clean rerun. Production build and preview on 850c31b passed 11/11 in 6.9 min including assistant and labels, before the travel-only cache. Raw trace tests with PROFILE_TRAVEL=1 passed 2/2. The strict composed check passed separately in 28.23 s. CAD proof committed in 8effdb3.

npm run validate on the revised seat cut passed 85 geometry fixtures including V6.0 and V6.1. Overall exit 1 at the catalog check, 18 passed and 28 failed. Native validation downstream of that check did not run. This is engineering evidence only. No manufacturing or main release.
