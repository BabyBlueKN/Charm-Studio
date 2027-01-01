## Changelog

### 2026-12-31: AI assist on the automatic split, before the cut

- A new check box "AI assist" under the tools of the 3D Splitter, off by default. "Split it for me" plans and checks the parts as before. Then the signed-in Claude or Codex looks at numbered pictures of the plan from six sides, with close-ups of doubtful places, and answers with steps of a fixed list: join, leave out, take, add a part by pointing, give a patch to another part, move an edge, rename, connector.
- Before it asks, the app puts small stray patches with the parts they belong to itself.
- The app carries the steps out, measures after each and takes back what made the plan worse. Three rounds and ten minutes at most, with Stop.
- "What AI assist changed" lists each change with its own Undo and one for all of them, and what should be looked at by hand.
- No API key. The assistant gets no tools, files or web, and its answers are checked in the helper and in the page. Without a sign-in the box says so and the split goes on without it. Design and limits: `docs/design/AI_ASSIST.md`.
- The helper tells how many tokens a question took.

## Test results

### 2026-12-31 · AI assist before the cut (branch `claude/ai-assist`)

- Unit: `src/ai/assist.test.ts` (8) checks the strict reading of answers and the helper with made-up Claude and Codex programs: no tools, no keys passed on, folders deleted, one question at a time, stop, refusals. `src/split/assist.test.ts` (8) checks what makes a plan worse, points and numbers in the pictures, and the seam across plain skin.
- Unit: `src/split/assistRun.test.ts` (4) runs it with a made-up model and assistant: stopped while a worse step is measured, that step is taken back and told; a step that could not be measured does not stay; a change by hand in between stays, and the list is then only to read.
- Browser: `ai-assist.spec.ts` (2) with a made-up assistant on a made-up doll: changes, a worse step taken back and told, single and full undo, stop, and no sign-in.
