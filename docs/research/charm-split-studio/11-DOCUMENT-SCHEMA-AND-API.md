# 11. Document, storage and worker interfaces

Proposal, not compiled. Names follow `packages/document/src/types.ts`, schema 14 today.

## Principles

1. The original model is never changed. A split is a **recipe**; parts are results.
2. Every cut, joint and part has a stable id. Results know which recipe step made them.
3. Big data lives outside the project JSON, addressed by its hash.
4. One command layer for buttons and MCP. One user action is one undo step.

## Types (schema 15)

```ts
export interface AssetRef { sha256: string; bytes: number; kind: 'mesh' | 'texture' | 'labels' }

export interface MeshNode extends NodeBase {
  kind: 'mesh';
  source: {
    asset: AssetRef; fileName: string; format: 'stl' | '3mf' | 'obj' | 'glb';
    unitScale: number; unitsConfirmed: boolean;
    up: 'y' | 'z';                       // shown on import, never applied silently
    triangles: number; textures?: AssetRef[];
  };
  health: MeshHealth;
  repairs: RepairStep[];                 // only those the user accepted
}

export type MeshIssue = 'open' | 'non-manifold' | 'flipped' | 'inside-out' | 'duplicates'
  | 'overlapping-shells' | 'self-intersecting' | 'thin' | 'bad-numbers';
export interface MeshHealth {
  ready: boolean; shells: number; volumeMm3: number;
  issues: { kind: MeshIssue; count: number }[]; engine: string;
}
export interface RepairStep { id: string; kind: 'weld' | 'merge' | 'fill' | 'orient' | 'union' | 'rebuild' | 'remesh'; params: Record<string, number>; maxDeviationMm: number }

export type Vec3 = [number, number, number];

export interface SplitPlan {
  id: string; name: string; targetId: string; targetHash: string;   // hash of the model it was made for
  goal: 'manual' | 'colour' | 'parts' | 'fit' | 'fastest' | 'filament' | 'support' | 'purge'
      | 'surface' | 'fewest' | 'strongest' | 'balanced';
  regions?: { labels: AssetRef; items: { id: string; name: string; locked: boolean }[] };
  cuts: CutOp[];                          // ordered
  joints: Joint[];
  parts: PartInfo[];
  limits: { printerId: string; maxParts?: number; minWallMm: number; allowScale: false };
  estimates: Estimate[];
  madeBy: 'user' | 'assistant' | 'optimizer';
}

interface CutBase { id: string; enabled: boolean; on: string; /* part id */ pick?: LoopPick[] }
export type CutOp =
  | CutBase & { type: 'plane'; origin: Vec3; normal: Vec3 }
  | CutBase & { type: 'loop'; points: SurfacePoint[]; smooth: number; surface: 'auto' | 'plane' | 'height' | 'membrane' }
  | CutBase & { type: 'region'; regionIds: string[]; smooth: number }
  | CutBase & { type: 'grid'; counts: Vec3; origin: Vec3; rotation: Vec3; edge: 'flat' | 'wave' | 'jigsaw' };
export interface SurfacePoint { tri: number; bary: [number, number]; pos: Vec3 }
export interface LoopPick { near: Vec3 }  // survives small edits better than a loop number

export interface Joint {
  id: string; cutId: string; partA: string; partB: string;
  type: 'none' | 'peg' | 'key' | 'dowel' | 'magnet' | 'dovetail' | 'socket' | 'inlay' | 'snap' | 'screw' | 'hinge' | 'ball' | 'custom';
  at: Vec3; axis: Vec3; size: Record<string, number>;
  clearancePerSideMm: number; clearanceSource: 'default' | 'user' | 'measured'; auto: boolean;
}

export interface PartInfo {
  id: string; key: string;               // stable: plan id + cut ids + side, e.g. "c1+/c3-"
  name: string; visible: boolean; color?: string; filamentId?: string;
  orientation?: [number, number, number, number]; plate?: number;
  result?: { asset: AssetRef; volumeMm3: number; size: Vec3; status: 'ok' | 'stale' | 'failed'; why?: string };
}

export interface Estimate {
  source: 'own' | 'bambu-studio' | 'printed'; printerId: string; profile?: string; version?: string;
  minutes?: [number, number]; grams?: [number, number]; supportGrams?: number; purgeGrams?: number;
  at: string; forHash: string;           // hidden as soon as the plan changes
}
```

`Project` gains `splitPlans: SplitPlan[]` and `assets: AssetRef[]`. `MeshNode` joins the `SceneNode` union. Migration 14 to 15 adds two empty lists; schema 14 files must open unchanged (test).

**Recompute:** a cut's key is the hash of its inputs. Changing cut 1 marks everything after it stale, reruns in order and reuses results with the same key. `LoopPick` and joints are found again by position; if that fails within 1 mm they are marked "check this", never dropped.

## Storage

| | Now | Proposal |
|---|---|---|
| Project | `.wcad` JSON, 64 MB limit | JSON stays; with assets the file becomes a ZIP: `project.json` + `assets/<sha256>` |
| Browser | IndexedDB | plus an asset store; unused assets removed after history is trimmed |
| Undo | patches, 200 steps | unchanged, patches hold hashes only |

The six owner figures are 21 to 41 MB each as GLB, so JSON alone cannot work. Importers must limit file size, triangle count, texture size and ZIP expansion, and reject paths.

## Worker contract (`packages/mesh`)

Mirror `packages/kernel/src/client.ts`: newest request wins, restart after a crash, time limit.

```ts
export interface MeshApi {
  load(job: Job, file: Uint8Array, format: string, opts: { unitScale: number }): Promise<Loaded>;
  check(job: Job, mesh: AssetRef): Promise<MeshHealth>;
  repair(job: Job, mesh: AssetRef, step: RepairStep): Promise<{ mesh: AssetRef; health: MeshHealth }>;
  section(job: Job, mesh: AssetRef, plane: { origin: Vec3; normal: Vec3 }): Promise<SectionLoop[]>;
  run(job: Job, plan: SplitPlan, until?: string): Promise<SplitResult>;
  validate(job: Job, result: SplitResult): Promise<Gate[]>;
}
export interface AnalysisApi {
  colourRegions(job: Job, mesh: AssetRef, o: { maxColours: number; minAreaMm2: number }): Promise<Labels>;
  shapeRegions(job: Job, mesh: AssetRef, o: { detail: number }): Promise<Labels>;
  seam(job: Job, mesh: AssetRef, a: SurfacePoint, b: SurfacePoint): Promise<SeamCandidate[]>;
  candidates(job: Job, mesh: AssetRef, o: PlanOptions): Promise<SplitPlan[]>;
  orientations(job: Job, mesh: AssetRef, o: { goal: string }): Promise<OrientationCandidate[]>;
}
/** Every reply repeats projectId and revision. The client drops replies that do not match. */
export interface Job { id: string; projectId: string; revision: number; signal: string; onProgress?: string }
export type MeshError = 'too-big' | 'bad-file' | 'not-closed' | 'cut-failed' | 'crosses-skin' | 'volume-changed' | 'out-of-memory' | 'cancelled';
```

The `projectId` check is a hard rule: SnapSplit3D twice put one model into another project because a late result was accepted.

A long WASM call cannot be interrupted, so **Cancel ends the worker** and starts a new one. Transfer buffers; do not copy. Free every WASM object in `finally`.

## Packages and data flow

```mermaid
flowchart TB
  web[apps/web/src/split] --> cmd[split commands] --> doc[packages/document]
  mcp[MCP adapter] --> cmd
  cmd --> split[packages/split: plans, scoring, placement]
  cmd --> mesh[packages/mesh: worker, Manifold]
  cmd --> ana[analysis worker] --> split
  split --> defaults[packages/defaults]
  mesh --> store[(asset store: packages/persistence)]
  mesh --> io[packages/io: GLB OBJ 3MF STL]
  cmd --> cat[packages/catalog: plates] --> b3[packages/bambu3mf]
  cmd -. optional .-> helper[local slicer helper]
```

| Package | May import | Must not import |
|---|---|---|
| `split` | document types, defaults | React, Three, Manifold |
| `mesh` | io, manifold-3d | React, OCCT |
| `apps/web/src/split` | all public entries | package internals |

| Repo place | Change |
|---|---|
| `document/src/types.ts`, `project.ts`, `serialize.ts` | Types, version 15, migration |
| `persistence` | Asset store |
| `io` | GLB, OBJ, 3MF readers; today only STL |
| `render/src/viewport.ts` | Mesh nodes, region colours, apart view, seam lines |
| `catalog/src/plates.ts` | Reuse `usableArea`, `checkPlacement`, `arrange`, `placeParts` |
| `bambu3mf` | Parts from meshes; keep the gates |
| `AGENTS.md` rule 1, `ARCHITECTURE.md:20`, `DECISIONS.md` | Wording for imported models; resolve the Manifold contradiction |

## Commands

`importMesh`, `acceptRepair`, `createPlan`, `duplicatePlan`, `deletePlan`, `addCut`, `updateCut`, `removeCut`, `toggleCut`, `setRegions`, `mergeRegions`, `renamePart`, `lockPart`, `addJoint`, `updateJoint`, `setOrientation`, `assignFilament`, `arrangePlates`, `applyPlan`, `exportParts`. Each runs through `DocumentStore.transact` with a plain label for Undo.
