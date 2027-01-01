## Changelog

### 2026-12-31 Pose: loose pieces go where they belong

- **A braid, a flower or another thing that is a piece of its own goes along with the limb it belongs to.** What counts is where it touches the figure; one that hangs in the air right beside a hand goes with the hand. Something that stands on the plate by itself, such as a second figure, stays.
- **When the app is not sure it says so**: one line names the loose piece that stays, and "Take it along" takes it along. Undo takes that back.
- In a model of very many small pieces each of them is kept from being swallowed by a hand, not only the 32 largest, and a cape or another open sheet over a loose piece does not stop the limb any more.

## Test results

### 2026-12-31 Pose: loose pieces go where they belong

`packages/mesh/test/bendPose.test.ts` and `apps/web/src/pose` pass (65). New: a pole from the plate to the back of the head stays and is named with the ball on it; a bar that only touches a ball on the head stays with its beads; the same bar on the head itself goes along, also full of beads; of 200 small pieces the last one is seen when it is swallowed; an open sheet does not count as inside; the line in the panel, "Take it along" and Undo.

Private trials on finished parts put together in one file (0.85 to 2.2 million triangles, 14 to 2687 pieces): on six figures the head takes its hair, eyes, mouth, earrings and crown along, and the dress stays. Hair in one piece with a long braid down to the dress stays and is named. A stick in a hand, also one that hangs 1.8 mm off, goes along; a staff that stands on the plate stays and is named. Finding the joint took 4 to 9 seconds, and 33 seconds for an arm beside 2687 pieces, on a busy computer. Turns of these parts stopped after 0 to 9 degrees.
