# Claude progress — artwork editor, UI, AI and visualisation

Branch `claude/artwork-ai-editor`, worktree `../Charm-Studio-Claude`, baseline `origin/main` 23ba5c4. Dev server for this worktree: `npm run dev -- --port 5174` (port override on the command line; the shared Vite config is unchanged). Separate `node_modules` installed in the worktree.

## Coordination status
- `docs/collaboration/WORKTREE_SETUP.md`, an integration branch and the foundational contracts **did not exist** on the remote at 2026-12-13. This branch was created from `origin/main` and must be rebased or merged onto Codex's integration branch when it is published. No integration branch was created by Claude.
- Requests to Codex: see [architecture §4](ARTWORK_EDITOR_ARCHITECTURE.md#4-proposed-shared-contract-needs-codex) (entity schema, treatments, commands, validation format, mesh face→entity map, glyph identity).

## Completed
| Item | Files | Status |
|---|---|---|
| UI and reuse audit | `docs/claude/UI_AUDIT.md` | Done (self-review) |
| Editor architecture + contract proposal + review notes | `docs/claude/ARTWORK_EDITOR_ARCHITECTURE.md` | Proposal, awaiting Codex |
| Artwork tree and selection model (not yet wired into UI) | `apps/web/src/editor/artworkTree.ts`, `.test.ts` | Implemented, 5 unit tests |

## Interfaces consumed
`StampNode`, `ProfileRegion`, `profileBounds`, `profilePointCount`, `REGION_EDIT_POINT_LIMIT`, `commands.moveStampRegion` (referenced only) from `@charm-studio/document`.

## Missing dependencies
Artwork entity schema with persistent IDs; treatment commands; per-entity relief in stamp geometry; validation records with locations; face→entity map on display meshes; glyph identity; owner value for the "primary relief target"; teddy-jumpsuit and baby-goat reference images.

## Test results
Shared `docs/TEST_RESULTS.md` is left to Codex. 2026-12-13, Node 22.23.5, this worktree:
- `npm run typecheck`: pass. `npm run lint`: pass.
- `npm test`: 461 passed, 1 failed (46 files). The failure, `packages/persistence/test/storage.test.ts` › "a second page with the same session id gets its own session", **also fails on the unmodified baseline** `main` 23ba5c4 (reproduced twice). Not caused by this branch; reported to Codex (persistence owner).
- New `apps/web/src/editor/artworkTree.test.ts`: 5/5 pass.
- Playwright: NOT RUN (no UI change in this commit).

## Known limitations
Selection keys are ordinal. No production UI control was added, so no unfinished feature is exposed.

## Integration readiness
`artworkTree.ts` is self-contained in the app and safe to integrate; it changes no shared package.
