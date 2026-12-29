## Changelog

### 2026-12-29 - 3D Splitter - Undo brings the plan back, and nothing of it is left out in silence

- **Undo after cutting a plan shows the plan again**, with its groups, names, connectors and gaps, on the model as it was made smooth for it. One more Undo goes back through the changes to the plan, and then before the smoothing. What is changed in the plan before Redo is there again after the next Undo.
- **A part whose cut was taken back**, as it broke the model into too many pieces, is now in the list of what is still to be cut, so "Continue" tries it again. Before, it was named once and then forgotten.
- **Group says when it switches a separate rim off**, by name: the rim goes round a part of the group, so it stays on. Ungroup brings it back.
- Undo after the cut of a plan, then Cancel on the plan that is shown again: Redo still has the cut.

## Test results

### 2026-12-29 - group repairs

- **Unit tests**, each failing before: a cut that comes with a heap of crumbs is taken back, named with its reason, and cut later; a plan with a group, a new name, a connector and a gap is the same after the cut and Undo, also after a change, Redo and Undo, and can be cut as it is; the message names the rim, also with the body among the chosen parts.
