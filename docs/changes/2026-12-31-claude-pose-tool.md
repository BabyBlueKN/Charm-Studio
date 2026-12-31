## Changelog

### 2026-12-31 Pose: lift an arm, bend a leg, turn a head

- **New tool "Pose" in Edit of 3D Imagine (W-88).** Click where the movement starts, click what should move, and drag it. The figure follows at once and keeps its colors; each drag is one step of Undo. A smaller handle, and "Turn" in the panel, turn it about its own length, as for a head.
- **Joints do not pinch.** The limb bends like a tube: its cross-sections keep their shape and its middle keeps its length. It stops before the skin would fold or go through something.
- **A hand beside a skirt does not take the skirt along.** What moves is found along the skin, not through the air. An arm that has grown together with the dress is said to be so, and one button opens the tool that frees it. Arms whose hands are joined to each other do not move, and that is said too.
- A figure that stood on the plate stands on it again after a pose, in the same step of Undo. When the model was split already, the panel says so, and Split asks before the split is replaced.
- Under More: how soft the joint is, and brushes for what goes along and what stays. By keyboard too. [Design](docs/design/POSE_TOOL.md)
- An arm bends in the upper arm for now, not at the shoulder yet: the bend begins where the arm leaves the body.
- Undo and Redo bring back what was painted with the brushes together with the shape. An Undo right after Done is not overtaken by a shape that is still being made. While the exact shape is made a line says so, and a file that is asked for waits for it. The Download menu stays open when that shape arrives, a turn by arrow key counts also when Done comes right after it, and Undo shows the design when Pose is opened again at once.

## Test results

### 2026-12-31 Pose

`packages/mesh/test/bendPose.test.ts` (15) on a figure made up for it, 100 mm tall. An arm lifted by 60 degrees changes the volume by 0.04 %, a leg bent by 51 degrees and a head turned by 45 by less than 0.01 %; 0.4 %, 0.4 % and none of the skin is stretched by more than half; nothing goes through itself that did not before. `e2e/pose.spec.ts` (7, with axe): an arm by two clicks and a drag, Undo and Redo, by keyboard; the head with the soft joint and the brush; the leg that ends on the plate again; the arm that has grown together with the skirt; the model that is split already; a stroke of the brush and its Undo; a file asked for right after Done; the Download menu that stays open when the shape arrives. `apps/web/src/pose/undo.test.ts` (10): Undo and Redo of a stroke, on the screen, in the worker and in the design; Undo during a stroke, after Done and after Another place while the shape is still made; Pose opened again right after Done; a turn by key followed at once by Done or Another place; a change by somebody else during a turn.

On a detailed model of 1,113,000 triangles, in Chrome on the owner's computer: what goes along is found in 2.1 s, a picture every 18 ms while dragging (19 ms for the slowest twentieth), the exact shape 1.4 s after letting go. On three detailed figures heads, a bun and a braid that hang free move; arms with joined hands and a head whose hair has grown to the shoulders are refused. Clicks along the arms had once taken a slanted cut across both arms; 70 such clicks are refused now or, at a fingertip, harmless. No print was made for this change.
