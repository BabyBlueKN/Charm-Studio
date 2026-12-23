## Changelog

### 2026-12-22 - Check before printing, for the parts of a split model (CX-49)

- **One button in the 3D Splitter looks at all parts and says in plain words what would go wrong**: walls thinner than the 0.4 mm nozzle, with how thin; parts that run into each other; and parts that cannot be pushed into place, with what is in the way. Under "Check before printing", once there are two parts or more.
- Every finding is marked on the model. "Show me", or a click on the mark, chooses its part and moves the view to a side from which the place is seen, also with the parts apart.
- It checks the parts as they would be printed, with the holes for their pegs and hollow inside, and waits for those first. It shows how far it is, can be cancelled, and changes nothing. What it found goes when the parts change.
- **Findings are estimates from the shape, and the panel says so.** When nothing is found it says what it looked for, and never that a figure is ready.
- To put the figure together it takes it apart in thought, one part or several at once, each in a straight line: along its peg, or as its cut was planned, or any other way there is when it has no peg. Turning a part in at an angle is not tried.
- Edges that run out to nothing, as tapered seams have, are no findings: a thin place counts only where the surface is thin for 1.5 mm all round (twice as far where it is next to nothing).
- New: `packages/mesh/src/partsCheck.ts` (pure, no cutting library), its limits in `splitterDefaults.partsCheck`. NOT TESTED in print: where the limits really lie.
- Not checked: how tight parts fit, how strong they are, support, and the loose pegs themselves.

## Test results

### 2026-12-22 - CX-49, Windows, Node and Chrome

- PASS - types and lint.
- PASS - `partsCheck.test.ts` (new): found are a thin plate, a thin fin, a hole too near to the surface, parts in each other, a plug with a rim wider than its hole, a part shut in, a part behind one that is itself held, and pegs that point the wrong way or are too long for the room. Not reported are edges of 12 to 45 degrees, a cone, a 1.2 mm patch of colour with slanted edges, an eye with its plug, a flat cut near the top of a ball, touching faces, and parts that go together only in one order or only in pairs.
- PASS - `beforePrint.test.ts` (new), `model.test.ts` (six new), `worker.test.ts` (two new).
- PASS - Chrome, `parts-check.spec.ts` (new), light and dark: two thin sails found, marked, chosen and turned to with the parts apart; nothing found in a ball in two halves, with and without a peg.
- Shown by 36 deliberate breaks, one at a time (34 in the code with unit tests, 2 in the view with the browser test): a test fails for each. A rule for the least size of a thin place, which no test could tell from the others, was taken out again.
- PASS - Chrome, the owner's two real models (private, not in the repository), after Split it for me, with pegs and without. One in 12 parts, 291,000 triangles: one finding, the mouth does not go into the head. One in 11 parts, 559,000 triangles: nothing found. 4 to 9 s each when the pegs are ready; 15 and 22 s the first time, with the wait for the pegs. Cancel answers in about 0.1 s. After this run only directions that are tried twice were left out, for speed; the findings on the same parts were the same afterwards, in Node.
- Compared with exact solids (Manifold) on both: no two parts share any volume where they sit; each part the check takes off is free along that way (at most 1 mm3 in common, 0.13 mm deep on average); and none of 150 straight ways lets that mouth out (at best 46 mm3 in the way).
- Found on the way, not changed here: on the made-up test figure at 141 mm, a strip of the shell's band is split off 0.2 to 0.3 mm thin, and its "Rectangles" connector is a tongue only 0.3 mm thick. The check reports both, rightly.
- PASS - Chrome, one worker: `parts-check`, `model-split` and `clean-split`, 56 of 56 (15.6 min). 222 related unit tests passed, 3 skipped. The full suite was NOT RUN here.
- NOT RUN: slicing and printing. The limits are NOT TESTED in print.
