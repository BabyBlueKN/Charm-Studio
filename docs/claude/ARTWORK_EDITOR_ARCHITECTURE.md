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
`apps/web/src/editor/artworkTree.ts`: stamp → feature → outer/inner outline; selection = ordered keys + anchor; toggle, shift-range within one kind, select-all-of-kind, similar-size selection, pruning after document changes, and `selectionCommands` that lists only commands that exist. Keys are currently `stampId/r<ordinal>[/outer|/h<j>]` — an adapter over today's ordinal identity. Switching to persistent entity IDs changes only `buildArtworkTree`.

## 3. Viewport sync
2D and 3D highlight the same keys. Required from kernel/render: display meshes carrying per-face entity IDs (a `Uint32Array` face→entity map alongside positions) so a 3D pick resolves to an entity key and a key resolves to faces to highlight.

## 4. Proposed shared contract (needs Codex)

### 4.1 Entity
```ts
interface ArtworkEntity {
  id: string;                    // persistent, survives re-trace where matched, reorder, undo
  parentId: string | null;       // groups, text object → glyphs
  kind: 'region' | 'outline' | 'glyph' | 'text' | 'shape' | 'path' | 'image' | 'svg' | 'group';
  geometry: ProfileRegion[];     // readable orientation, mm
  treatment: Treatment;
  locked: boolean; visible: boolean;
  source?: { kind: 'trace' | 'svg' | 'text' | 'shape' | 'ai'; colour?: string; label?: string; confidence?: number };
}
type Treatment =
  | { kind: 'primaryRelief' | 'secondaryRelief'; heightMm: number; crownMm?: number; taperDeg?: number }
  | { kind: 'transferCavity'; wallMm: number; floor: 'open' | 'backing' }
  | { kind: 'recessedEmboss'; depthMm: number }
  | { kind: 'solid' | 'outlineOnly'; strokeMm?: number }
  | { kind: 'excluded' };
```
Defaults for every numeric field must come from `packages/defaults` and the current standard (5° draft per R23.5 §2.1; reductions only per §2.3).

### 4.2 Validation result consumed by the UI
`{ entityId, code, severity, message, location?: [x, y], appliedDraftDeg?, minGapMm? }[]` — so warnings can be clicked to select and zoom (R23.5 §2.5 requires marking each reduced segment).

### 4.3 Commands the UI needs (none exist yet except move)
| Command | UI control |
|---|---|
| `moveStampRegion` (exists, ordinal) | Position |
| `setEntityTreatment(ids, treatment)` | Treatment picker, AI recommendations |
| `setEntityTransform(ids, dx, dy, rotDeg, scale)` | Position/rotation/scale |
| `excludeEntities(ids)` / `restoreEntities(ids)` | Exclusion and restoration |
| `groupEntities` / `ungroup` / `booleanEntities(op)` | Grouping and Boolean UI |
| `addTextEntity`, `addShapeEntity`, `addPathEntity`, `addImageEntity` | Universal composition |
| `splitRegion(id, cut)` / `mergeRegions(ids)` | Semantic region editing |
| `regenerateBackingAndCutter(stampId)` with explicit approval when size would change | No silent resize |
| `pressingDepth(stampId, depthMm)` → contact map | Pressing simulator, release-risk view |

Commands must be deterministic, validate inputs, and be callable from both UI and AI tool layer with the same arguments.

### 4.4 Schema
Requires a document schema bump with migration from `artwork.detail` (each detail region → `region` entity with `primaryRelief` at the stamp's current `detailMm`), preserving saved geometry exactly.

## 5. Image conversion and AI
- Offline: existing trace pipeline + area edits; add colour-quantised segmentation that keeps a colour label per region (needed for colour-based selection), JPEG input, manual 4-point perspective correction applied to the raster before tracing. Deterministic, worker-based.
- AI-assisted: providers return **labels and treatment proposals for entity IDs**, never geometry. Geometry stays from deterministic tracing; uncertain labels are shown for manual confirmation. All AI writes go through §4.3 commands as one draft transaction (apply/rollback = one undo step).

## 6. Engineering review notes on current geometry (for Codex)
- `contours/stamp.ts` builds one relief height and one mode per stamp: multi-level relief and transfer cavities need per-entity heights in the shell builder, including shared walls where a cavity meets relief.
- Region identity is ordinal (`profile.ts` comment). Re-tracing or any reorder silently retargets edits, AI tickets and selections; persistent IDs are a prerequisite for "Learn from corrections" and presets.
- Text stamps store merged outlines only, so per-glyph height/taper is impossible without glyph identity from `typography`.
