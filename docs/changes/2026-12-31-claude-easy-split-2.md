## Changelog

### 2026-12-31 Split and Print easier to follow: one place that says what is being done, plain words for joints, the plan alone, and a thickness ring

- **While something works**, the steps that are done stand with a check mark above the one being done, and its seconds run: while a model is prepared or cut, while Print works on the plates, and while it slices.
- **Print** says in one place, over the plate, what it is working on. Save rests until that is done and says why when pointed at. The status bar says the same words, no longer "Ready".
- **Joints in plain words.** "Taper" is now "Slides in", and "Auto" in the plan is "Best for this part". The assembly sheet, the messages and the fit test use the same words. Join says it when some parts slide in and the others are flat and glued. In a list of more than six joints, three or more that are held in the same way have one line, which opens, where a piece is called only after its color and place; Head and Body keeps its own line.
- **An open plan has the panel to itself.** The other ways to split are away until the plan is cut or canceled. "Click a new part" stands in the plan itself.
- **Small parts that look alike** have one line in the plan, such as "Yellow, 3 pieces": three or more of one color and about one size, with names that only say where they lie. One tick takes or leaves all of them, and the line opens to its pieces. A part that a person renamed, changed or locked, or that may come out rough, keeps its own line.
- **Measure, Arm or leg:** a ring round what is under the pointer, straight across the arm, leg or braid, with how thick it is there. A click keeps the ring. Two numbers mean that it is flatter one way.

Not changed: files, saved plans, and what the assistant calls the connectors (`taper`, `auto`).

## Test results

### 2026-12-31 Split and Print easier to follow

- New: `workSteps.test.ts`, `alike.test.ts`, `around.test.ts`, `easy-plan.spec.ts` (the plan alone, flowers in one line, the cut, the joints; and what Print says while it works) and the last test of `measure-tile.spec.ts`. All green in the short run on GitHub.
- Where words changed, tests ask for the new ones; what they prove is the same.
- By eye, with an invented doll of 13 parts at 1440 by 900: the plan and the joints in light and dark, the cut and Print in light.
