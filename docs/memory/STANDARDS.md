# Standards map

Pointers, not copies. Read the source before applying it.

| Topic | Authority |
|---|---|
| Hard rules (14), definition of done, phase gate | [AGENTS.md](../../AGENTS.md) — read in full before any code change |
| Manufacturing (cutters, stamps, handles, DuoLock, profiles, 3MF) | [CURRENT_STANDARD](../../reference/charm-cookie-cutter/CURRENT_STANDARD.md) → R23.5, V7 supplement, P1 gates; read in full per task |
| Geometry formulas and legacy defaults | [GEOMETRY_SPECIFICATIONS](../GEOMETRY_SPECIFICATIONS.md) (pre-V6 content; see KNOWN_ISSUES drift) |
| Defaults in code | `packages/defaults/src/index.ts` only (rule 5) |
| Module boundaries | [ARCHITECTURE §3](../ARCHITECTURE.md) |
| Tests and evidence | [TEST_PLAN](../TEST_PLAN.md), record in [TEST_RESULTS](../TEST_RESULTS.md); release [RELEASE_CHECKLIST](../RELEASE_CHECKLIST.md) |
| Delegation, claims, report templates | [AGENT_COLLABORATION](../development/AGENT_COLLABORATION.md) |
| Licences | [FONT_LICENSES](../FONT_LICENSES.md), `THIRD_PARTY_LICENSES` |

## Invariants worth remembering

- Exact OCCT B-rep is the truth; never measure or export from display meshes. mm internally, degrees in UI.
- Heavy work in the kernel worker; cancel stale jobs. No placeholder UI.
- Schema change ⇒ migration + save/reopen test per legacy revision. Never silently change user critical dimensions.
- Bug fix ⇒ regression test; test non-default parameters.
- Never claim done/passed/sliced/printed without evidence; label self-review vs independent review.
- Never label parts food-safe.
- Validation before merge: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, relevant `npm run test:e2e`; `npm run validate` for export/geometry (needs FreeCAD + Bambu Studio on the owner machine).
- Each milestone updates CHANGELOG, TEST_RESULTS, affected REQUIREMENTS, CHARM_TRACE, TASK_QUEUE and this memory.

## Code map (entry points)

Detail: [CURRENT_STATE](../handover/CURRENT_STATE.md) table.
`apps/web/src` (App.tsx, state/actions.ts, ui/, contours/, export/, text/, ai/) · `packages/`: core, defaults, document (schema, serialize), sketch, kernel (client.ts/worker.ts, occt/*), render, contours (Clipper2, stamp.ts), typography (HarfBuzz), persistence (IndexedDB), io, catalog, printopt, bambu3mf · `tools/`: validate (Python), bambu (check-export.ts), printopt (compare.ts), charm-mcp.mjs · e2e in `apps/web/e2e` (Playwright, Edge). Test hook `window.__webcad.viewport` is the Viewport object (e2e depend on it).
