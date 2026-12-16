# Project state

Snapshot 2026-12-14, verified against main `7cb53b3`, branch `claude/compassionate-fermat-ugoogk` @ `3a32483`, GitHub PR/issue/CI listings. Recheck live state before acting on it.

## Product

Charm Studio (formerly Claude-Web-CAD; renamed 2026-12-13): local-first web CAD for FDM printing, with Cookie Cutter Studio, Text & Stamp Studio and Bambu Studio 3MF export. Public repo `BabyBlueKN/Charm-Studio`. Vision: [PROJECT_VISION](../handover/PROJECT_VISION.md); spec [SPEC_ORIGINAL](../SPEC_ORIGINAL.md) (never edit); acceptance criteria [REQUIREMENTS](../REQUIREMENTS.md).

## Implemented on main [V]

- Phases 0–10 done 2026-12-10 (v1.0.0 tag), then 1.1–1.1.8 owner-feedback rounds. Historical phase completion does not qualify current manufacturing gates.
- Project schema **13** (`packages/document/src/project.ts` `CURRENT_SCHEMA_VERSION`). Migrations preserve V6.0 (schema 11) and V6.1 (12) sets.
- New matched sets use **R23.5 cutter (17 mm, 0.50 edge) + Handle V7.1 WedgeLock, glued in** on the pressing balance point (`packages/defaults/src/index.ts` ~L215, `isBalancedMount`; `contours/src/stamp.ts` `balancePoint`; `kernel/src/occt/stampNodes.ts`; compiled parts `occt/v71Parts.json`). Status per feature: [CHARM_TRACE](../CHARM_TRACE.md).
- Export is **geometry-only** for P1 purposes; historical Bambu 3MF export path coexists.
- Optional AI assistant + local MCP bridge (`tools/charm-mcp.mjs`), see [CHARM_ASSISTANT](../CHARM_ASSISTANT.md).
- Last full local check (Codex, LEAD-01, 7cb53b3): typecheck, lint, 474/474 unit, build pass; e2e import 4/4 locally.

## Release gates (all OPEN)

| Gate | Status |
|---|---|
| Main CI | **FAILING** since `80a72ed` (run 49214816706): `apps/web/e2e/import.spec.ts:122` waits for `import-summary`. Last green: `4e5caf5`. → CX-01 |
| V7 coupon slicing | NOT RUN → CX-02 |
| P1 native profiles / round trip / slicing | NOT RUN for current parts |
| Physical fit / qualification | NOT RUN; printing on hold pending owner approval |
| Bambu preset redistribution licence | Owner decision open ([RELEASE_CHECKLIST](../RELEASE_CHECKLIST.md)) |
| Public deployment | Not approved |

## Priority

Owner directive 2026-12-14: cookie cutter production readiness first. See [COOKIE_PRODUCTION_PLAN](../management/COOKIE_PRODUCTION_PLAN.md). CX-01 merged to main (`635a41d`, PR #18); main CI rerun pending at that time.

## Coordination (live source: [TASK_QUEUE](../management/TASK_QUEUE.md))

| ID | Owner | State 2026-12-14 |
|---|---|---|
| LEAD-01 | Codex → Claude | Handover delivered (PR #17 draft, `de45d8a`, docs only). **Accepted with follow-ups**, recorded in TASK_QUEUE (`dd84c7a`). PR #17 run 49332700995 failed at import.spec.ts:79 (:122 passed): same import-summary race, not caused by the docs. |
| TEAM-01 | Claude | Team routine + `tools/agents/dispatch.ps1` committed `bf9a326` (Claude + two Codex accounts, hub and spoke, per-worktree ports, locks). |
| CX-01 import CI | Codex acct 1 | Revision 1 blocked by the Codex sandbox lockout (KNOWN_ISSUES). Earlier draft: uncommitted fix in `Charm-Studio-cx01` (per-selection worker in ImportArtwork.tsx + regression test). Temporary port 15174 in playwright.config must not ship. |
| CX-02 V7 coupon slice | Codex acct 2 | Ready after CX-03 frees account 2 (needs Bambu Studio lock). |
| CX-03 recovery (PR #6) | Codex acct 2 | Main merged in cleanly. Neither dispatch changed anything: the first had writes declined, the second hit the sandbox lockout. Blocked. |
| CX-04 PR #13 rebase | Codex | Waiting for CX-01. |
| CX-05 per-worktree dev ports | Claude | Built on `claude/workspace-redesign` (`CHARM_DEV_PORT` for dev server and Playwright; preview stays 127.0.0.1:4173); lands with that PR. |
| W-01..W-04 workspace redesign | Claude | First increment built on `claude/workspace-redesign` (worktree `../Charm-Studio-ws`): see [WORKSPACE_REDESIGN](../management/WORKSPACE_REDESIGN.md). Next: W-05 merge the piece-editor branch. |
| PR #9 multilevel relief | held | Needs owner decision: schema 16 vs 13, V6.1 vs V7. Claude owes options memo. |
| PR #15 CAD MCP | held | After CX-01..04. |
| PR #2, #4 | open | #2 overlaps CX-01 (import fix + handoff docs); #4 Bambu path selection (issue #3). |

Other local worktrees (Codex-owned, do not touch without checking): multilevel (Claude/Codex/Integration), multilevel-v61, pr9-review, relief-core (staged work), leadership. Stash `stash@{0}` on codex/charm-r23-p1 is preserved.
