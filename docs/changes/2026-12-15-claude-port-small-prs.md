## Changelog

### 2026-12-15 — Long duplicate names stay valid

- Duplicating a piece with a long name keeps "copy" and "copy N" within the project's 200-character name limit, so a project with long duplicate chains still opens (from Codex PR 13).

## Test results

### 2026-12-15 · Ported from old Codex PRs (lead, branch `claude/port-small-prs`)

- `packages/document/src/document.test.ts` (17): 25 copies of a 120-character name stay distinct and the project reopens unchanged.
- Closed as superseded: PR 2 (import changes since rewritten), PR 4 (main has its own nozzle-rule handling; validation self-test passes on main with `tools/validate/.venv`), PR 15 (pairing reworked in PR 49), PR 42 (CX-14 to CX-16 queue entries). PR 13's fitted-size preview is not ported: the studio has changed since. PR 9 stays open as the source for the relief port.
