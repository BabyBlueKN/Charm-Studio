# Claude progress — artwork editor, UI, image processing, AI and visualisation

Branch `claude/artwork-ai-editor`; cloud worktree `/home/user/Charm-Studio-Claude` (own `node_modules`); dev server `npm run dev:claude` (port 5174). Fast-forwarded to `integration/multilevel-studio` 6bc0f72 (schema 12) on 2026-12-13; no history rewritten.

## Completed
| Item | Files | Status |
|---|---|---|
| UI and reuse audit | `docs/claude/UI_AUDIT.md` | Done (self-review) |
| Editor architecture, contract gap requests | `docs/claude/ARTWORK_EDITOR_ARCHITECTURE.md` | Requests §4.1 1–5 adopted by Codex in schema 12; 6 and triangle picking deferred |
| Artwork tree + selection model: relief draft by persistent ID (entity → contour → segment), legacy fingerprinted ordinal stamps; toggle/range/kind/size/treatment/colour/label/glyph selection; pure treatment, exclusion and lock edits; revisioned commit | `apps/web/src/editor/artworkTree.ts` (+ test) | Implemented, 16 tests. All Codex review findings on e9ee87d addressed in cfadc54 |
| Independent review of relief preview engine | `docs/claude/REVIEW_RELIEF_ENGINE.md` | R1 (nested features rejected) blocks both benchmarks |
| Experimental relief editor panel (`?relief` only): offline conversion UI, tree + 2D view selection, similar-selection tools, treatment/exclude/lock edits via the revisioned command, kernel pressing check with contact table and issues | `apps/web/src/ui/ReliefPanel.tsx`, `App.tsx`, `styles.css`, `e2e/relief.spec.ts` | Implemented; hidden by default |
| Owner reference benchmarks: teddy jumpsuit (PNG) and baby goat (WebP) stored as supplied with provenance and hashes; e2e drives generic controls only (colour roles, Same colour / Similar size, Fill holes, Merge, Exclude, Restore, hollow treatment) and records the kernel verdict | `fixtures/artwork/benchmark-*`, `fixtures/artwork/BENCHMARKS.md`, `e2e/benchmarks.spec.ts`, `docs/claude/images/*` | Both drafts carry the §8 treatments. After Clean outlines, the jumpsuit builds a valid solid; the goat is rejected by R9 (shared wall) only |
| Editor commands added: Fill holes (selected inner outlines or all holes of whole features), Merge features (union with optional gap bridging by morphological closing, keeps the first feature's identity), similar-size limited to same colour and exclusion state, selection legend | `artworkTree.ts`, `ReliefPanel.tsx`, `styles.css` | 16 tree tests |
| Manufacturing warnings and reinforcement: Too thin (included features narrower than the minimum crown everywhere) and Reinforce (thin-only growth through the shared `thicken`, keeping identity, keeping 0.6 mm gaps to every included feature, refusing joins and splits, run in the imaging worker against a captured revision) | `artworkTree.ts`, `imaging/{worker,client}.ts`, `ReliefPanel.tsx` | 4 new tree tests; jumpsuit outlines 0.08–0.46 mm → ≥ 0.58 mm |
| Synchronized 2D/3D relief selection: the kernel preview solid is shown in the viewport on request (display-only layer beside the scene, coloured per feature from `faceGeometry`, selection in magenta, framed when first shown); a click on a feature selects it in the shared relief selection (Ctrl/Shift toggles, backing clears), the 2D view, tree and contacts table follow | `packages/render/src/{reliefMesh,viewport}.ts`, `apps/web/src/editor/reliefView.ts`, `ViewportPanel.tsx`, `ReliefPanel.tsx`, `e2e/relief.spec.ts` | 3 render tests (incl. BVH triangle reordering), 1 browser test clicking each feature in 3D |
| Per-colour transfer fills: Make transfer turns whole features into hollow transfer cavities with a chosen fondant colour (default: the feature's traced colour), reusing or creating the fill treatment from the shared transfer targets | `artworkTree.ts`, `ReliefPanel.tsx` | 2 tree tests; goat eyes and nose carry their own fills |
| Relief-height map (ordinal blue ramp for crowns, red for pockets below the backing), Fondant Transfer Map (cavities in their fondant colour, lines outlined) and a downloadable printable fondant filling guide (per colour: sheet thickness, cavities, outline area, kernel capacity only from a passing whole-design preview of the same revision; R24.0 §3 procedure marked untested; no food-contact claim) | `apps/web/src/editor/reliefMaps.ts` (+ test), `ReliefPanel.tsx` | 4 unit tests, 1 browser test (maps, axe, guide with kernel capacities); benchmark fondant maps in `docs/claude/images/` |
| Clean outlines: removes tracing artefacts under 0.1 mm and closes slits narrower than the drafted root clearance, as one reported, undoable edit on whole unlocked features (split pieces keep treatment and source, with new IDs) | `artworkTree.ts` (`prepareOutlines`), `ReliefPanel.tsx`, `e2e/benchmarks.spec.ts` | 1 tree test. With the unmodified kernel, the jumpsuit builds a valid solid (10,944 mm³) after 6.93 mm² of clean-up; the goat is left with R9 (shared wall) only |
| Universal composition on any relief draft: Add text (shared typography, Vietnamese, curved, tracking, kerning, bold, imported fonts, font preview, optional thin-stroke reinforcement), per-letter glyph identity (Whole glyph), Add shape (shared cookie shapes, filled or outlined), Move/Rotate/Scale and Delete for whole unlocked features, and a pre-check before adding (overlap, crown width, kernel root clearance) | `apps/web/src/editor/compose.ts` (+ test), `apps/web/src/ui/ComposePanel.tsx`, `ReliefPanel.tsx`, additive `clusters` in `packages/typography` | 5 compose tests, 1 typography test; jumpsuit with "Bé" and a heart builds a valid solid (11,359 mm³); goat recorded only (R9) |
| Imaging worker + latest-wins client | `apps/web/src/imaging/{worker,client}.ts` | Implemented |
| Offline image conversion: 4-point perspective rectification, exact quarter turns/mirror, deterministic Lab k-means colour segmentation (border/alpha background, merging), per-colour tracing via shared contours into one registered mm frame → schema 12 draft | `apps/web/src/imaging/{geometry,segment,layers}.ts` (+ test) | Implemented, 11 tests (incl. anti-aliasing fringe and blend-like real colours). Used by the relief panel; not in the legacy import dialog |

## Interfaces consumed
`@charm-studio/document`: ReliefPreview.mesh.faceGeometry (schema 14), ReliefArtwork, ReliefEntity, ReliefContour, Treatment, ReliefReply, applyRelief, validateRelief, DocumentStore, StampNode, profile helpers. `@charm-studio/contours`: traceRaster, defaultContourOptions, ringArea, normalize, closing, Raster/Region/Vec2. `@charm-studio/defaults`: reliefTargets. `@charm-studio/core`: newId, stableStringify. No shared package modified.

## Missing dependencies
Fixes R1, R2b (traced counters rejected) and R2–R7 in the engine review; per-triangle geometry IDs; draft↔stamp link; owner decision on the experimental 4 mm / 2 mm targets.

## Test results (2026-12-13, Linux, Node 22.23.5, this worktree, after merging schema 14)
- typecheck, lint, `npm run build`: pass.
- `npm test`: 513 of 514 pass. The one failure is the persistence duplicated-tab test, which needs Web Locks. Node 22 has no `navigator.locks`, so the heartbeat fallback runs, and that fallback does not give the duplicate a new session ID.
- Playwright (bundled Chromium, `PW_PORT=5174 PW_CHANNEL=bundled PW_EXECUTABLE=/opt/pw-browsers/chromium`): **full suite 52 passed, 7 skipped, 0 failed (10.1 min)**. This includes 3 relief tests and 2 owner benchmark tests. The kernel verdict for both benchmarks is "Draft conflicts with the approved outline" (R2c).

## Known limitations
The editor is visible only with `?relief` and is labelled experimental and draft-only. Segmentation runs in the imaging worker; its timing is shown in the panel but has not been benchmarked on large pictures. Perspective correction has a four-corner picker (drag or arrow keys; rejected unless the corners form a convex quadrilateral; rotating or mirroring removes it). The treatment picker does not yet follow the selection's current treatment. Colour segmentation is flat-colour oriented: photographs with shading will need the AI-assisted labelling path or manual merging. Segment/outline-level treatment commands are disabled until the engine builds mixed walls. Reinforce reports any remaining thin area but does not yet highlight it.

## Handoff state (2026-12-13, paused)
Branch head includes the merge of `codex/multilevel-engine` cb7d7c0 (schema 14). See the "Claude update 4" entry in `docs/RELIEF_HANDOFF.md` for the known goat benchmark test break after the merge and the checks not yet re-run.

## Integration readiness
`apps/web/src/editor` and `apps/web/src/imaging` are app-only and ready for Codex review/integration. Next: of colour layers through the existing paired provider path, conventional versus multi-level comparison, the pressing-depth simulator view and release-risk visualisation on top of the kernel's contact data.

## AI feature labelling (2026-12-13)

| Item | Files | Status |
|---|---|---|
| Labelling contract (tool schema, validation, picture limits) shared by browser, preview server and MCP adapter | `apps/web/src/ai/labelContract.ts` | Implemented, unit tested |
| Feature facts, numbered map picture, accepted rows → editor operations (fill holes, transfer fill, primary, exclude) | `apps/web/src/editor/aiLabels.ts` | Implemented, unit tested |
| Provider route `/__charm_label` (OpenAI Responses, Anthropic Messages, image input, shared request limit) | `apps/web/labelServer.ts`, `apps/web/assistantServer.ts` | Implemented; tested with mocked transport only, no live call |
| Paired MCP route `/__charm_mcp_label`, tools `inspect_relief` and `label_features` (image content block) | `apps/web/labelBridge.ts`, `tools/charm-mcp.mjs` | Implemented; real stdio adapter tested in the production preview |
| Review UI: per-row check, role override, low confidence unchecked, one undoable edit, stale proposals discarded | `apps/web/src/ui/AiLabels.tsx` | Implemented; axe WCAG 2.1 A/AA clean |
| Hole-filling transfer rows start unchecked, show holes and area, need **Fill N holes** confirmation; exact shared-profile treatment reuse (Codex review, High/Medium) | `apps/web/src/editor/aiLabels.ts`, `artworkTree.ts`, `src/ui/AiLabels.tsx` | Implemented, unit and e2e tested (`1325bd3`) |
| Label share: absolute deadline, no delivery to a closed request, one of concurrent submissions; lifetime tests (Codex review, Medium) | `apps/web/labelBridge.ts`, `src/ai/labels.test.ts` | Implemented, unit tested (`1325bd3`) |
| Clean outlines as a reviewed worker proposal; Merge by named anchor, mixed state refused (Codex review, High) | `apps/web/src/editor/artworkTree.ts`, `src/ui/ReliefPanel.tsx`, imaging worker | Implemented, unit and e2e tested (`ecb251c`) |
| Editable relief text (schema 16 `ReliefText`): Update text in place, whole-run transform, partial-edit refusals, Convert to outlines | `apps/web/src/editor/compose.ts`, `artworkTree.ts`, `src/ui/ComposePanel.tsx`, `ReliefPanel.tsx` | Implemented, unit and benchmark e2e tested (handoff update 13) |
| Inspect & Repair (offline): findings with proposed editor commands, destructive fills confirmed, one undoable apply | `apps/web/src/editor/inspect.ts`, `src/ui/InspectRepair.tsx` | Implemented, unit and e2e tested (handoff update 14) |

Tests: 19 new unit tests; `e2e/labels.spec.ts` 2/2 on the production preview (real MCP adapter, and a simulated provider); full preview suite 11/11; `node tools/test-charm-mcp.mjs` passed with the updated tool list; dev relief suite 6/6. Live Claude or Codex app sessions and real provider calls were not exercised. Learn from Corrections is not built.
