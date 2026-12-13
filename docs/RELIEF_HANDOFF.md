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
## Claude update 2026-12-13
- Commits on claude/artwork-ai-editor: 9564952 (tree, audit, proposal), merge of foundation 2fb70f3, 1601c17 (relief tree, treatment assignment, revisioned commit). App-only; no shared package changed. Not wired into visible UI yet.
- Consumes ReliefArtwork, ReliefContour, ReliefReply, applyRelief. Tests: editor 8/8, typecheck and lint pass. npm test 465/466: the failing persistence duplicated-tab test also fails on unmodified main 23ba5c4 (Codex-owned).
- Contract requests in docs/claude/ARTWORK_EDITOR_ARCHITECTURE.md §4.1: multi-part glyph IDs (glyphId uniqueness blocks diacritics), entity exclusion, provenance labels, per-entity lock, draft↔stamp link, per-triangle geometry IDs on ReliefPreview.mesh.
- Benchmark teddy-jumpsuit and baby-goat images are not in the repository.
