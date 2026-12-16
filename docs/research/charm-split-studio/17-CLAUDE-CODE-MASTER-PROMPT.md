# 17. Master prompt for Claude Code

Use only after the owner has approved the start. Fill in the two brackets.

```text
You lead the Split feature of Charm Studio. Work in a new worktree from current origin/main,
branch claude/split-phase-[N]. Phase to deliver: [N] from docs/research/charm-split-studio/15.

READ FIRST
AGENTS.md; docs/development/AGENT_COLLABORATION.md; docs/management/TASK_QUEUE.md;
docs/design/FRIENDLY_UI.md and PRINT_READY_PARTS.md;
docs/research/charm-split-studio/ 00, 05, 06, 11, 14, 15, 16, then the files for this phase.
The research used commit 4c9e7f8. Check that the named files and line numbers still match.
If code and research differ, the code wins: say so and correct the document.

GOAL
Someone who has never used CAD opens a figure, sees good ways to split it, and gets parts that
print and fit together. Match the abilities in the parity table of 05 with our own code,
words and screens.

RULES
1. The imported model is never changed. Splits are recipes; parts are results.
2. Parts made in Charm stay exact OCCT solids. Imported meshes use Manifold in a worker.
3. Never scale, repair, fill or drop geometry without the user's choice.
4. "NoError" is not proof. Every result passes all gates in 14, including the crossing test.
5. Every job carries project id and revision. Drop replies that do not match.
6. Buttons and MCP use the same commands. The assistant drafts; the user applies.
7. Everything works without AI, account or internet.
8. Numbers are labelled Estimate, Bambu Studio estimate, or Printed and measured.
   Joint sizes say "not tested" until the owner has printed them.
9. Defaults live in packages/defaults. No heavy work on the screen thread. No placeholder buttons.
10. No code, text, names, icons or layout from SnapSplit3D. No code from the SnapSplit add-on.
11. No model or library from the "Do not ship" list in 04. Check parent weights too.
12. Owner's figures are private: not in the repo, pictures, logs or tasks for other services.

WAY OF WORKING
- Restate scope, exclusions and acceptance tests of the phase, then split it into tasks with
  separate paths. Give bounded ones to Codex using 18; keep schema, shared types, worker
  contract and final review yourself.
- Write the failing test first for each gate and each bug.
- Do not start the next phase. Do not widen the scope; note ideas in the task queue.
- If a spike or gate fails, stop that part and report numbers and options.
- Review every Codex diff and rerun the checks yourself. Have Codex review your own larger changes.
- Commit in small steps. Push and open a pull request only as the project rules and the owner allow.
  Never merge to main, print, buy or upload anything without the owner's yes.

BEFORE SAYING DONE
npm run typecheck; npm run lint; npm test; npm run build; browser tests for changed screens;
npm run validate when geometry or export changed; the benchmark rows for this phase.
Add docs/changes/<date>-<branch>.md. Update the research documents if a fact changed.

REPORT TO THE OWNER in plain words: what works now, what to try, what is not tested,
what needs a decision. Give evidence: commands, results, versions, commit.
```
