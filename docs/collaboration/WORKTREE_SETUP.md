# Charm-Studio parallel worktrees

Fetched origin/main on 2026-12-13 at 23ba5c47abd9c03415cf3b13e93265c54fff1a5e. The original C:\Projects\Charm-Studio stays on main. The earlier relief checkout is an inactive draft, excluded from integration.

| Branch | Absolute path | Local command |
| --- | --- | --- |
| codex/multilevel-engine | C:\Users\Anonymous\.codex\worktrees\multilevel\Charm-Studio-Codex | npm run dev:codex |
| claude/artwork-ai-editor | C:\Users\Anonymous\.codex\worktrees\multilevel\Charm-Studio-Claude | npm run dev:claude |
| integration/multilevel-studio | C:\Users\Anonymous\.codex\worktrees\multilevel\Charm-Studio-Integration | npm run dev:integration |

Run the listed command from its checkout root with Node 26. Codex uses http://localhost:5173, Claude http://localhost:5174 and Integration http://localhost:5175. Strict port mode prevents silent switching. Each origin has separate browser storage. Run npm ci per checkout on lockfile changes. Keep node_modules, Vite caches and apps/web/dist local. Build with npm run build. The baseline dev E2E configuration targets 5173 and reuses listeners. Stop other development servers before running npm run test:e2e on a candidate to avoid testing another branch.

## Handoff and release
See [shared contracts and milestones](../RELIEF_HANDOFF.md). Codex coordinates merges. Start both branches at the tested foundation. Fetch before review, inspect status and git worktree list, and use fast-forward only to adopt an unchanged foundation. If work has diverged, preserve it and coordinate a reviewed merge. Exchange commit IDs and recorded evidence. Claude reviews manufacturing and Codex reviews UI, tracing and AI. Run all six checks and the applicable geometry and P1 gates on the combined candidate before main. No force pushes or automatic print jobs.