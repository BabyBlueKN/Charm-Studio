## Changelog

### 2026-12-19 - Split by colour works on painted models (CX-35b, part 1)

- **Split by colour no longer refuses painted models.** A colour on a painted model has many specks of a few mm²; one speck that stayed with the rest used to cancel the whole cut with "The parts would not have been what you chose". Specks smaller than 1 % of the colour are now judged together: up to 5 % of the colour's area may stay with the rest.
- **One colour that cannot be cut out no longer cancels the others.** The other colours are made, and the message names the colours that stay with the rest and why ("Colour 4 of 5 could not be cut out, so it stays with the rest: …").
- **Fill and connect leaves only the part that fails as cut.** Before, one part that did not pass the checks after filling and connecting sent every part back as cut; now that part is left as cut ("No connector: it could not be made safely") and the others are filled and connected again without it. Each try costs as much as the first (minutes on a large model), so it is tried three times at most, then the parts come back as cut.
- **Before a split by colour, the colours are made into parts that can be made.** A small thing of several colours close together, such as an eye with its pupil and its light (a patch with others inside it, under about 20 by 20 mm), is not split by colour at all and stays with the rest. A larger one comes off as one part and keeps its colours. A patch smaller than about 5 by 5 mm, or thinner than 2 mm on average, is too small to print and glue as a part and goes with the colour around it. The list of parts says how many patches each rule moved. Sizes in `splitterDefaults.clean.part` (NOT TESTED in print).
- **A dense part is split on a lighter copy.** Above 150,000 triangles, the part is first simplified, the surface moving at most 0.05 mm and every colour edge kept exactly (`splitterDefaults.clean.lighter`). Each new triangle keeps the colour and the place in saved choices of the triangle of the file it stands for.
- Fill and connect joins the bodies of one part into one solid, so bodies that touch after filling no longer make a part fail its checks.

## Test results

### 2026-12-19 - CX-35b part 1, Windows, Chrome

- PASS - `npx tsc -p tsconfig.json --noEmit`; ESLint with `--max-warnings 0` on the changed files.
- PASS - `npx vitest run packages/mesh/test/object.test.ts packages/mesh/test/proposals.test.ts packages/mesh/test/cleanSplit.test.ts`: 34 tests. New: a colour with one speck far away on the rest is cut (this test fails before the change with the owner's message); a colour that cannot be cut out is skipped and named while the other is made, and the error is still thrown when nothing can be cut; the words for skipped colours.
