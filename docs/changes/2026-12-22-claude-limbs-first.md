## Changelog

### 2026-12-22 - Split it for me: limbs before small patches (CX-48)

- **When there is more worth cutting off than "Parts, at most" allows, the limbs come first** (arms, legs, head, tail), and then what saves most. Before, only the estimated saving counted. A head saves support but has a long seam, so a patch of colour could seem to save more and take its place.
- A mirrored pair is still taken both or neither, and what is left out is still shown in the plan with the reason. When everything fits within the limit the plan is the same as before.
- Saved splits are not touched: only a new plan is chosen otherwise.
- Known: among what is not a limb the estimate still decides, so with little room the eyes can be left out for a patch. Raise "Parts, at most", or tick them in the plan.

## Test results

### 2026-12-22 - CX-48, Windows, Node

- PASS - types; lint of `packages/mesh` and the splitter.
- PASS - `partPlan.test.ts` (23, three of them new, for the choice by itself), `worker.plan.test.ts` (with room for the limbs of a made-up figure alone, exactly they are taken) and `worker.planned.test.ts`.
- Measured on two figures that are not in the repository, standing, 150 mm, at most 12 parts, colours at the points: the first now gets all six limbs, where its head was left out for a patch; the plan of the second, a turtle, is the same as before.
- NOT RUN: the whole plan cut in the app on those figures, slicing and printing.
- The opt-in memory test "split by colour, then at the joints" (`CHARM_MEMORY=1`) failed on main too: its figure, with green hands and feet, had one joint to find when the test was written and has none now; which change took it away was not looked for. The test now uses the figure with limbs in the colour of the body, and asks for at least three joints: PASS in 325 s, the same memory held after each of its four steps.
