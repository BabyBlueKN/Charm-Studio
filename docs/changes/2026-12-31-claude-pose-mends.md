## Changelog

### 2026-12-31 Pose: five faults mended

- **A change right after Done no longer loses the pose.** While the exact shape is still being made, a change that would overtake it, such as resizing or locking the same part, is not made; a message says so, and it works a moment later. Naming, coloring and deleting go on as before.
- **The last stroke of the brush counts**, also when Done, "Another place" or a file comes before it is worked in.
- **A second figure in the same file stays where it is.** Only eyes, buttons and other pieces that lie on the figure go along with the limb.
- **A hand stops before it takes a separate piece into itself**, also when it is so small that no skins cross any more.
- **Undo past "As before" no longer brings back what was painted with the brush** and then undone.

## Test results

### 2026-12-31 Pose: five faults mended

`apps/web/src/pose/undo.test.ts` (18, six of them new) and `packages/mesh/test/bendPose.test.ts` (40, two new) pass. Each new test fails on the code from before. Resizing and locking right after Done; the last stroke before Done, before "Another place" and before a file; "As before" with something painted, undone and redone; a second figure 80 mm beside the first, a button on the hand and a smaller one on that; a ball of 1 mm that the hand would swallow without any skins crossing.
