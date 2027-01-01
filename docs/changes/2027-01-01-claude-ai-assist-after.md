## Changelog

### 2027-01-01: AI assist after the cut

- With "AI assist" ticked, the signed-in Claude or Codex also looks at the cut parts: pictures put together and apart, close-ups, and what the check before printing found. It answers with the same steps as before the cut.
- Only the parts it changes are cut again. The check runs once more, and a round that made the parts worse is taken back as a whole. Two rounds and 20 minutes at most, with Stop.
- The list of changes has one Undo for each and one for all of them, as before the cut. A lock, paint or place chosen since stays.
- It does not begin while corrections wait under "Go over the parts", and says so.
- A part that has the color of the body can now be left on it: that no longer counts as a part lost, unless it was cut off to save support.
- Taking the pictures is much faster, before the cut too: to put the numbers on the parts, the whole model was drawn 1600 times for each picture, and now once.

## Test results

### 2027-01-01 · AI assist after the cut (branch `claude/ai-assist-after`)

- Unit: `src/split/assist.test.ts` (12) also checks what makes cut parts worse, which part of the plan a cut part is, and the color of the body.
- Unit: `src/split/assistCutRun.test.ts` (8), the whole run with a made-up model: a lock chosen since or between two rounds stays, waiting corrections are left alone, and a worse or unchecked round is taken back. Six of them fail on the version before.
- Browser: `ai-assist.spec.ts` (3), the new one with a made-up assistant on a made-up doll that is cut: one part cut again, the others kept, one change and then all of them undone.
- Unit: `packages/render/src/partsSight.test.ts` (3): the parts in all cells of a picture come from one drawing, and are the same as point by point.
- On GitHub the browser test once took longer than its 400 s: two rounds of pictures of the cut doll took 164 and 185 s of them. The test now writes down each step with its time.
