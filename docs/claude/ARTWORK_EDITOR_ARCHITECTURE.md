# Artwork editor architecture and proposed shared contract

Status: **PROPOSAL for coordination with Codex** (2026-12-13). Nothing in §4 is implemented in shared packages. Codex owns `packages/document`, `contours`, `typography`, `kernel` and manufacturing defaults; this document states what the UI needs from them.

## 1. Layering
```
apps/web/src/editor/      UI-only: tree, selection, inspector view-models, shortcuts (Claude)
apps/web/src/ai/          orchestration, provider adapters, MCP tool contract (Claude)
packages/document         canonical artwork entities + deterministic commands (Codex)
packages/contours|typography|kernel  geometry, validation, pressing-depth (Codex)
packages/render           viewport, entity highlighting, maps/visualisations (Claude, interactions)
```
Rules: the editor never computes manufacturing geometry; every control calls a document command; previews of uncommitted edits use the existing draft-store pattern (`ai/tools.ts draftEdit`) evaluated by the kernel worker.

## 2. Selection model (implemented, UI layer)
`apps/web/src/editor/artworkTree.ts`, two builders over one tree type:
- `buildReliefTree(ReliefArtwork)`: **the target**. Draft → entity → outer/inner contour → directed segment, keyed by the persistent IDs of the schema 11 contract (`docs/RELIEF_HANDOFF.md`).
- `buildArtworkTree(StampNode)`: legacy adapter for schema ≤10 stamps (ordinal keys `stampId/r<i>[/outer|/h<j>]`), used only until stamps are expressed as relief drafts.

Selection ops: toggle, shift-range within one kind, all-of-kind, similar size, same treatment, prune after document change. `selectionCommands` lists only commands that exist. Draft edits (`assignTreatment`) are pure; `commitRelief` sends the whole draft through `applyRelief` with the project ID and revision captured at proposal time, so stale edits are refused.

## 3. Viewport sync
2D and 3D highlight the same keys. `ReliefPreview.contacts` maps entity → `relief/<entityId>` geometry IDs. Still needed: a per-triangle geometry-ID array on `ReliefPreview.mesh` (or one mesh group per geometry ID) so 3D picks resolve to entities. Triangle indices are never used as identity.

## 4. Shared contract: adopted (Codex, 2fb70f3)
Consumed: `ReliefArtwork`, `Treatment` (`raised | recessed | hollow`, height, draft, crown), `ReliefEntity` (+ optional `glyphId`), `ReliefContour` with per-segment IDs and treatment overrides, `ReliefCommand` (`replace | clear | undo | redo`, revisioned), `ReliefRequest`/`ReliefPreview` (press depth, contacts, volume). R23.5 + P1 stay in force; the 4 mm raised / 2 mm hollow targets are experimental pending review and physical testing.

### 4.1 Gaps found while consuming it (requests to Codex)
1. **Multi-part glyphs.** `validateRelief` claims `glyphId` as a globally unique ID, so two entities cannot share one glyph occurrence. Vietnamese diacritics (ế, ộ), i/j dots and any glyph that traces to several islands cannot be grouped as one glyph. Proposal: validate `glyphId` format only, not uniqueness against entities, or add a separate glyph table.
2. **Exclusion and restoration.** No `excluded` state; deleting an entity loses it. Proposal: `excluded?: boolean` on the entity (kept in the draft, ignored by geometry).
3. **Outline-only and solid.** The assignment's outline-only / solid / secondary relief treatments map onto `raised` with different crowns and heights, which works if crown semantics are documented for solids. Please confirm.
4. **Provenance for semantic and colour selection.** No place for source colour, semantic label or confidence. Proposal: optional `source?: { colour?: string; label?: string; confidence?: number; origin: 'trace' | 'svg' | 'text' | 'shape' | 'ai' }` on entities; ignored by geometry.
5. **Lock / visibility per entity** for "keep approved artwork locked while adding text" (§3 of the assignment). Proposal: optional `locked?: boolean`, enforced by `validateRelief` diffing against the previous draft.
6. **Draft ↔ stamp link.** `project.relief` is one draft per project with no reference to a stamp node; backing and cutter regeneration need to know which stamp it belongs to.

## 5. Image conversion and AI
- Offline: existing trace pipeline + area edits; add colour-quantised segmentation that keeps a colour label per region (needed for colour-based selection), JPEG input, manual 4-point perspective correction applied to the raster before tracing. Deterministic, worker-based. Output = a `ReliefArtwork` draft with fresh IDs.
- AI-assisted: providers return **labels and treatment proposals for entity IDs**, never geometry. Geometry stays from deterministic tracing; uncertain labels are shown for manual confirmation. AI output is parsed into typed edits, applied with `assignTreatment`-style pure functions, validated, previewed, then committed with `commitRelief` as one undo step. Untrusted output is never bound directly to commands.

## 6. Engineering review notes on current geometry (for Codex)
- `contours/stamp.ts` builds one relief height and one mode per stamp: per-treatment heights, hollow cavities and shared walls where a cavity meets relief are not implemented yet (expected per RELIEF_HANDOFF step 3).
- Legacy stamp region identity is ordinal (`profile.ts`). Region moves and AI tickets on schema ≤10 stamps retarget silently if regions are re-traced; migrate them to relief IDs.
- Text stamps store merged outlines only; per-glyph editing depends on typography emitting glyph-occurrence IDs (see 4.1.1).
