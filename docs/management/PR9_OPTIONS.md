# PR 9 (multilevel relief): options

Lead memo, 2026-12-19. Owed since 2026-12-14.

## Where it stands

- Branch `codex/multilevel-engine`, stacked on PR 8. 234 files, +21,993 / −432. It is **595 commits behind main**.
- Built for schema 15/16 and Handle **V6.0 TwistLock**. Main is now on schema 14+ with **V7.1** (glued by default, owner decision 2026-12-16). V6.0 is superseded.
- What it adds that main lacks:
  - the experimental **relief editor**: several heights in one stamp, about 14 files (`relief.ts` in document and kernel, `ReliefPanel.tsx`, `reliefMaps.ts`);
  - a bundled offline manufacturing profile with sizing provenance;
  - some MCP hardening.
- Much of the rest has since been rebuilt on main in another form: image import measuring, the assistant, MCP limits and the piece editor.
- Its own gates are open: relief is kept out of production export, the printer catalog comparison fails 28 of 46, and nothing is physically qualified.

## Options

1. **Rebase or merge PR 9 as it is.** Hundreds of conflicts against code main has since rewritten, plus a schema and handle standard that main no longer uses. High risk, and most of the work would be thrown away during the merge.
2. **Close PR 9 and port only the relief engine onto main** (recommended). Take `packages/document/src/relief.ts`, `packages/kernel/src/occt/relief.ts` and their tests as a new, small task on today's schema and V7.1. Build the editor UI fresh, following the Friendly UI rules. Keep relief out of export until draft and cavity checks pass, as PR 9 already required. The branch stays on GitHub for reference.
3. **Close PR 9 and drop multilevel relief.** Today's stamps already have raised-detail heights per piece, which covers much of the need.

## Recommendation

Option 2, scheduled after the cookie-cutter production gates (physical fit test, C4 first real set). It touches the manufacturing standard (stamp heights and draft), so it starts with a short standard note for the owner, not code.

Until then, PR 9 stays open as a draft for reference. Closing it changes nothing on main and loses nothing, because the branch remains.
