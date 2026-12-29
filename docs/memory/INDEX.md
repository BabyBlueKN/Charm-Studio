# Memory index

Compact entry point to project memory. Last sync: **2026-12-28** at main `54d8a502` (one 3D workspace for Editor and Splitter, cuts by hand take any shape).
Memory is a navigation layer: it records conclusions and points to the canonical source. When code or a newer owner decision contradicts memory, trust the source and fix the memory.

## Startup protocol (every session)

1. CLAUDE.md is auto-loaded. Read this file, then [SESSION_HANDOFF.md](SESSION_HANDOFF.md).
2. `git fetch -q && git log --oneline -1 origin/main` — if it moved past the SHA above, run `git log --oneline <sha>..origin/main` and read only relevant commits; also `gh pr list` and `git worktree list` when coordinating.
3. Load other files below only when the task needs them. Never rescan the whole repo to rebuild context recorded here.
4. Before editing code, standards or manufacturing files, read AGENTS.md in full (hard rules). Manufacturing work also needs the current standard (see STANDARDS).

## Files

| File | Holds | Read when |
|---|---|---|
| [SESSION_HANDOFF.md](SESSION_HANDOFF.md) | Last session's context, in-flight work, next actions | Always at startup |
| [PROJECT_STATE.md](PROJECT_STATE.md) | Verified status: schema, handle revision, CI, PRs, worktrees, gates | Planning, status reports, assigning work |
| [DECISIONS.md](DECISIONS.md) | Dated decisions with status (owner-approved / lead / proposed / superseded) and rationale | Before changing direction, re-proposing an approach, or answering "why" |
| [STANDARDS.md](STANDARDS.md) | Where each standard lives, key invariants, code map | Writing or reviewing code; manufacturing tasks |
| [LAYERLING.md](LAYERLING.md) | Layerling (AGPL) investigation: pinned commit, upstream files, licensing stance, proposed CX-L tasks | General-CAD work: mirror, split, shapes, engine choice |
| [WORKSPACE_REDESIGN](../management/WORKSPACE_REDESIGN.md) | **Owner directive 2026-12-14 (UI/UX):** audit, layout, unified 2D/3D architecture, face-aware placement, roadmap W-01..W-12 and what is built | Any UI, shell, theme, 2D view, selection, snapping or drag-and-drop work |
| [COOKIE_PRODUCTION_PLAN](../management/COOKIE_PRODUCTION_PLAN.md) | **Current top priority (owner 2026-12-14):** cookie cutter audit, gap table, P0–P4 backlog | Any cookie cutter, editor or AI-editing work |
| [KNOWN_ISSUES.md](KNOWN_ISSUES.md) | Open bugs, debt, doc drift, gotchas, failed approaches | Debugging, before trying a "new" approach, test runs |

No separate memory ARCHITECTURE or ROADMAP: they would duplicate [docs/ARCHITECTURE.md](../ARCHITECTURE.md) (stable design), [docs/handover/CURRENT_STATE.md](../handover/CURRENT_STATE.md) (code entry points) and [docs/management/TASK_QUEUE.md](../management/TASK_QUEUE.md) (live priorities and assignments).

## Maintenance protocol

Update incrementally, in the same commit as the work, when: a decision is made or rejected, an owner requirement changes, a feature lands or changes, a bug is fixed or found, Codex completes a task (ingest its completion report, not its transcript), priorities change, a milestone is reached, or a session ends. Always refresh SESSION_HANDOFF and the sync line above at session end.
Tag claims: **[V]** verified against code/CI/tests (with SHA or date) · **[O]** owner decision · **[L]** lead decision within owner scope · **[P]** proposal · **[?]** unverified · **[S]** superseded (keep one line + pointer, delete detail).
More than one Claude session may share this checkout: check `git status` and recent commits before editing shared docs, and leave TASK_QUEUE to the session that holds the dispatch board (team routine: single coordination writer).
Never store secrets, account emails, workstation paths, owner assets or private transcripts here: this repository is public. Machine-specific facts live in Claude's native memory only.
