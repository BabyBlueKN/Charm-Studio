# Project state

Snapshot 2026-12-19 (Claude, lead), main `4a32746`. Recheck live state before acting on it. The 2026-12-14 snapshot this replaces is in git history.

## Product

Charm Studio (formerly Claude-Web-CAD; renamed 2026-12-13): local-first web CAD for FDM printing, with Cookie Cutter Studio, Text & Stamp Studio and Bambu Studio 3MF export. Public repo `BabyBlueKN/Charm-Studio`. Vision: [PROJECT_VISION](../handover/PROJECT_VISION.md); spec [SPEC_ORIGINAL](../SPEC_ORIGINAL.md) (never edit); acceptance criteria [REQUIREMENTS](../REQUIREMENTS.md).

## Implemented on main [V]

- 2026-12-29, 3D Splitter: a finished part can be locked (`split/lockParts.ts`, `packages/mesh/src/keptJoints.ts`; saved in a recipe of version 4, which older versions refuse). How it works: [SPLIT_TOOLS](../design/SPLIT_TOOLS.md), "Locking a part".
- 2026-12-29, 3D Splitter: other splits of the same figure are kept (`splits` in the recipe, `split/splitsKept.ts`), compared side by side (`CompareSplits.tsx`) and taken whole or in part. How it works: [SPLIT_TOOLS](../design/SPLIT_TOOLS.md), "Comparing two splits".
- 2026-12-29, 3D Splitter: a plan that is stopped or breaks keeps its finished parts (`PlanCut.open`, `cutRest`, `KeepCut.tsx`); before, Stop cut nothing. How it works: [SPLIT_TOOLS](../design/SPLIT_TOOLS.md), "A cut that is not finished".
- 2026-12-29, 3D Splitter: the seam of a finished joint is moved by dragging a point (`split/seamDrag.ts`, `seamMove.ts`, `seamPlan.ts`, `SeamPanel.tsx`); only that joint is cut again, also for cuts without a plan. How it works: [DRAG_A_SEAM](../design/DRAG_A_SEAM.md).
- Since the snapshot, to 2026-12-22 (main `4048c28`): the 3D Splitter's Split it for me with inlays, limbs, shell and tail (CX-35 to CX-37, CX-41), See inside (CX-44), dots drawn and edited by hand with sharp corners (CX-45a), support-free checks (W-62, schema 25), hosting on the owner's own computer (PR 198) and CI in four browser groups (PR 199).

- Phases 0–10 done 2026-12-10 (v1.0.0 tag), then 1.1–1.1.8 owner-feedback rounds. Historical phase completion does not qualify current manufacturing gates.
- Project schema **18** (`packages/document/src/project.ts` `CURRENT_SCHEMA_VERSION`). Migrations preserve V6.0 (schema 11) and V6.1 (12) sets.
- New matched sets use **R23.5 cutter (17 mm, 0.50 edge) + Handle V7.1 WedgeLock, glued in** on the pressing balance point (`packages/defaults/src/index.ts` ~L215, `isBalancedMount`; `contours/src/stamp.ts` `balancePoint`; `kernel/src/occt/stampNodes.ts`; compiled parts `occt/v71Parts.json`). Status per feature: [CHARM_TRACE](../CHARM_TRACE.md).
- Export is **geometry-only** for P1 purposes; historical Bambu 3MF export path coexists.
- Optional AI assistant + local MCP bridge (`tools/charm-mcp.mjs`), see [CHARM_ASSISTANT](../CHARM_ASSISTANT.md).
- Since 2026-12-14: workspace redesign (W-01 to W-22, W-29 to W-33, W-38, W-40, W-60, W-61), the 3D Splitter, Photo & Stickers (PR 132, 134), the AI chat with Claude or Codex editing stamps, cookies and the 3D Editor (PR 141, 142, 144). Live roadmap: [WORKSPACE_REDESIGN](../management/WORKSPACE_REDESIGN.md).
- Main CI green on `4a32746` (2026-12-19). Vitest about 1,350 tests.

## Release gates (all OPEN)

| Gate | Status |
|---|---|
| Main CI | Green (2026-12-19) |
| Slicing of current parts (P1 native profiles, round trip) | Start routes sliced by `tools/bambu/start-routes.ts` (C2); full P1 gate NOT RUN |
| Physical fit / qualification | V7 receivers printed by the owner 2026-12-15 (receiver 3 best, glued by default); first real cookie set (C4) NOT RUN |
| Print settings in unverified exports | Owner decision open (PR 93, W-60) |
| Bambu preset redistribution licence | **Closed** 2026-12-20: owner chose to bundle Bambu printer settings files (AGPL-3.0, notices kept) |
| Public deployment | Not approved |

## Priority

Owner directive 2026-12-14: cookie cutter production readiness first. 2026-12-19: the owner asked to work through the whole roadmap again, quick items first, heavy ones once Claude usage resets.

## Coordination (live source: [TASK_QUEUE](../management/TASK_QUEUE.md))

Codex account 1 paused by the owner (2026-12-18); account 2 takes tasks under its 80 % weekly cap. Recent: CX-25 (PR 144, merged), CX-26 (PR 145), CX-27 (piece-edit speed, running).
