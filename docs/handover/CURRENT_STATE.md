# Engineering baseline • 14 December 2026

Audited public BabyBlueKN/Charm-Studio at main `7cb53b3` (576 tracked files). This is a dated snapshot. Fetch and compare before acting. The original checkout was on `13a76fb` (PR #15), local main at `23ba5c4`. Work from fresh upstream in isolation. See [queue](../management/TASK_QUEUE.md) for branches. The v1.0.0 tag and historical phases 0–10 predate current manufacturing gates.

## What runs on main

Paths below are relative to the repository. Use the package manifests and lockfile for actual dependencies. [Architecture](../ARCHITECTURE.md) includes early candidate technologies.

| Area | Implementation and verification entry points |
|---|---|
| Shell | Vite, React 19, TypeScript, Zustand. Follow apps/web/src/App.tsx, state/actions.ts and ui/. Keep the central viewport, left tools, inspector, tree and status feedback. Reuse styles.css light panels, blue accent, semantic warning/error colors, compact system text, keyboard shortcuts and accessible focus. See README controls and apps/web/e2e. |
| Editing | packages/core and defaults supply shared types and policy. document/src/project.ts creates schema 13 projects. commands, features and store.ts use Immer patches and inverses for undo. Keep project parameters separate from generated views. serialize.ts parseProject and serializeProject guard the .wcad boundary. Test migrations and save/reopen for each legacy revision. |
| Persistence | packages/persistence/src/index.ts uses IndexedDB through idb. Tab session identity, Web Locks and fallback heartbeat protect recovery records. Origin changes separate storage. Explicit file saves remain essential. Unsaved Open and recovery risks are tracked in #5. |
| Geometry | packages/sketch handles constraints and profiles. kernel/src/client.ts and worker.ts connect to replicad/OCCT WASM via Comlink. See occt/advanced.ts for feature evaluation. Keep expensive operations off the UI thread, invalidate stale jobs and evaluate exact shapes for manufacturing. packages/render owns Three.js WebGL2 interaction and progressive photoreal rendering. |
| Artwork | PNG/SVG tracing, background and area edits, connected-region movement, offsets and holes use apps/web/src/contours and packages/contours (Clipper2). Typography uses HarfBuzz, real outlines and physical cap height. Test Vietnamese marks, counters, narrow gaps, mirroring and fitted backings. See import.spec.ts and text.spec.ts. |
| Sets | packages/defaults/src/index.ts isBalancedMount, contours/src/stamp.ts balancePoint and kernel/src/occt/stampNodes.ts connect pressing-face geometry to the mount. Compiled V7 tooling lives in occt/v7Parts.json. Automatic and fitted backings grow, inadequate fixed sizes fail. Legacy V6.0 and V6.1 remain rebuildable. |
| Output | packages/io, catalog, printopt, bambu3mf and apps/web/src/export cover interchange, profiles, planning and packaging. STL and STEP support and historical Bambu exports coexist with the restricted P1 geometry path. See [Bambu compatibility](../BAMBU_COMPATIBILITY.md) and [optimization](../PRINT_OPTIMIZATION.md) for context only. |
| Optional services | Modeling needs no hosted backend. [Assistant](../CHARM_ASSISTANT.md) documents loopback pairing, model allowlists, OpenAI and Anthropic proposals, and the local stdio bridge in tools/charm-mcp.mjs. Share only authorized fields. Review the worker result before Apply. Keep provider keys server-side and pairing tokens private. |

## Release risks

- **CI** [main run 49214816706](https://github.com/BabyBlueKN/Charm-Studio/actions/runs/49214816706) failed at apps/web/e2e/import.spec.ts:122. The open helper at line 38 could not find import-summary. Check #2 before duplicating work. A passing branch run cannot clear this failure.
- **Approval** Review actual geometry, face and transferred impression before generating manufacturing files. Preserve one mirror, local draft evidence, actual clearance and artwork identity. Recheck reimported geometry and toolpaths. Missing checks hold the job.
- **Geometry only** Read [active standard](../../reference/charm-cookie-cutter/CURRENT_STANDARD.md) and linked documents. V7 supersedes the V5.1 handle schedule. The [coupon instructions](../research/v7/coupons/README.md) assign the three receivers to X2D PLA and the handle to A1 PETG. Clarify the supplement's “one plate” wording before slicing. Never combine unlike printer jobs. Hold printing for owner authorization. DuoLock sweep coupons do not establish integrated motion, assembly or retention.
- **P1** Verify full native presets and effective settings, round trip, actual slicing with mixed validator where applicable, then physical qualification separately. Record PASS, FAIL or NOT RUN. Keep unverified output geometry-only with process targets. Historical Wattson results and proxy slices cannot qualify new parts.
- **Distribution** [Release checklist](../RELEASE_CHECKLIST.md) leaves the Bambu data licensing decision and public deployment open. The repository is already public. Ask the owner to review redistribution promptly. Do not assume repository visibility grants deployment or redistribution clearance.
