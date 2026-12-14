# Layerling investigation (memory)

Full report: [docs/research/LAYERLING_INVESTIGATION.md](../research/LAYERLING_INVESTIGATION.md). Read that instead of re-scanning upstream.

- **Investigated commit [V]** `henmedia/layerling@a40a9aec` (2026-12-14, v1.202.0). AGPL-3.0-only. Re-check only if a task needs newer upstream behaviour.
- **Architecture [V]** Mesh-first: params → mesh; Manifold 3.5.5 is the modelling kernel; OCCT (occt-wasm 5.27 + brepjs 20.32) only for STEP and edge treatments (`cadBrep` cache); three-bvh-csg 0.0.19 in one file as fallback. Y-up, Z-up only at export. Undo = scene snapshots. `.lyl` = ZIP + hashed assets.
- **Key upstream files [V]** mirror `lib/mirrorPivot.ts`; split `lib/editorBooleans.ts` (`splitShapeByPlane`), `lib/manifoldSplit.ts`, `lib/modelSplit.ts`; shapes `types/layerling.ts`, `lib/shapeCatalog.ts`; STEP `lib/stepExport.ts`; history `lib/editorHistory.ts`.
- **Findings [V]** Mirror = per-shape flags + reflected position, same model Charm already has. Split turns bodies into `kind: "mesh"` triangles: params and B-rep lost, STEP skips them. Shapes = flat union + switches, not a registry.
- **Reusable dependencies [V]** manifold-3d, brepjs (Apache-2.0); occt-wasm (MIT/Apache + LGPL OCCT); three-bvh-csg, three-mesh-bvh (MIT). Upstream app code: none.
- **Licensing [O 2026-12-14 + P]** Owner: personal use only, no commercialisation. Private use of AGPL code has no obligations; the public repo would need Charm Studio under AGPL-3.0 (+ notices) before pushing any Layerling-derived code. Recommended: adopt AGPL-3.0. Until the owner confirms: clean-room. Copy only pure maths/planning (gears, threads, connector placement); Layerling's mesh-based modelling breaks rule 1.
- **Compatibility [V]** Charm is OCCT-B-rep-first, Z-up mm, same transform semantics (mirror before XYZ rotation). Gaps: split, generator registry, in-app manufacturing validation, arbitrary-plane mirror.
- **Decisions [P]** Engine option B (keep OCCT truth, add permissive libs selectively; Manifold only as validator = reverses 2026-12-09 drop, owner call). Split = exact `planeCut` feature, non-destructive. Registry = `ShapeGeneratorDef` + `generator` node, schema 14.
- **Tabled by owner 2026-12-14 [O]:** mirror, split and shapes are on hold; the owner chose the Detail level view feature instead (branch `claude/detail-level`, built clean-room from a screenshot).
- **Codex queue [P, not dispatched, tabled]** CX-L1 validation harness · CX-L2 generator registry · CX-L3 mirror plane/copy · CX-L4 exact split · CX-L5 manufacturing validation. Blocked on owner approval of engine + licensing and on the Codex sandbox lockout. Add to TASK_QUEUE only via the dispatch-board session.
