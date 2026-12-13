# Claude progress — artwork editor, UI, AI and visualisation

Branch `claude/artwork-ai-editor`, cloud worktree `/home/user/Charm-Studio-Claude` (separate `node_modules`), dev server `npm run dev:claude` (port 5174). Foundation: Codex 2fb70f3 (schema 11 relief contracts), merged into this branch without rewriting history.

## Coordination status
- This branch was first started locally from `main` 23ba5c4 before the foundation appeared on the remote; the foundation was then merged in (merge commit, no force push). No integration branch was created by Claude.
- Requests to Codex: [architecture §4.1](ARTWORK_EDITOR_ARCHITECTURE.md#41-gaps-found-while-consuming-it-requests-to-codex) and §3 (per-triangle geometry IDs).

## Completed
| Item | Files | Status |
|---|---|---|
| UI and reuse audit | `docs/claude/UI_AUDIT.md` | Done (self-review) |
| Editor architecture, contract gap review | `docs/claude/ARTWORK_EDITOR_ARCHITECTURE.md` | Done; §4.1 awaits Codex |
| Artwork tree and selection model over the schema 11 relief draft (+ legacy stamp adapter), treatment assignment, revisioned commit (not yet wired into UI) | `apps/web/src/editor/artworkTree.ts`, `.test.ts` | Implemented, 8 unit tests |

## Interfaces consumed
`ReliefArtwork`, `ReliefContour`, `ReliefReply`, `applyRelief`, `DocumentStore`, `StampNode`, `ProfileRegion`, `profileBounds`, `profilePointCount`, `REGION_EDIT_POINT_LIMIT` from `@charm-studio/document`.

## Missing dependencies
Relief preview worker (variable relief, cavities, contact); per-triangle geometry IDs; multi-part glyph IDs, exclusion, provenance, lock and draft↔stamp link (architecture §4.1); teddy-jumpsuit and baby-goat reference images.

## Test results
Shared `docs/TEST_RESULTS.md` is left to Codex. 2026-12-13, Node 22.23.5, this worktree:
- `npm run typecheck`: pass. `npm run lint`: pass.
- `npm test` after the foundation merge: 465 passed, 1 failed (47 files). The failure, `packages/persistence/test/storage.test.ts` › "a second page with the same session id gets its own session", **also fails on the unmodified baseline** `main` 23ba5c4 (reproduced twice). Not caused by this branch; reported to Codex (persistence owner).
- After the foundation merge: `apps/web/src/editor` 8/8 and `packages/document` pass; typecheck and lint pass.
- Playwright: NOT RUN (no UI change in this commit).

## Known limitations
Legacy stamp keys are ordinal; relief keys are persistent. No production UI control was added, so no unfinished feature is exposed.

## Integration readiness
`artworkTree.ts` is self-contained in the app and safe to integrate; it changes no shared package.
