## Changelog

### 2026-12-23 - Get your model ready: one step before cutting (CX-61, CX-62)

- **One button, Do it all for me.** It looks at the model and does only what that model needs, always in the same order: faults put right, loose bits taken away, rough places made smooth, colour lines made even, and fewer triangles last. Then it checks again and says in a short list what was done and what was not needed. Before and After can be looked at with one button, one undo takes all of it back, and it can be stopped.
- **A button for each job as well,** each with its state and its own undo: Smooth and repair, Fix colours, Simplify, Remove loose bits (shown before they go) and Stand it flat (only offered when the model does not stand by itself).
- **Lines where two colours meet inside a part are even now.** The jagged edge between iris, black and white becomes one smooth line. Specks take the colour around them and blurred edge colours go to one side. Corners, thin stripes, pupils and highlights stay. Where one filament has two shades beside each other, a pale claw on a darker sole, each keeps its own.
- **The tools of five sections are in one place.** Check the model, Enhance, Make lighter, Smooth a spot and Flat solid base are in this step or under its More. A model that needs nothing says so in one line.
- **Split it for me works with and without it.** When a model is in bad shape it offers this step first, in one sentence.
- **A cut works on a repainted or simplified model as on the model it was.** Such skin was taken for the face of an earlier cut, so a shell was not found to come free along its rim; and a kept choice did not name those triangles, so a cut could get other ones than were planned. Both hold for new cuts only.
- **A brace, props and the view of a chosen connector know repainted skin as skin.** They took it for the hidden face of a cut, so on a model made ready a brace or a prop could have been put where it shows.
- **Splits kept before open exactly as they were.** One made with this step is refused by a version from before.

## Test results

### 2026-12-23 - Get your model ready (CX-61, CX-62)

- New tests on made-up shapes: a jagged border becomes even while the area of each colour stays nearly the same and the solid stays closed; corner, stripe, pupil and highlight stay; no splinters are left beside the line; holes, doubled skin, wrong facing and bodies that share space are put right; the jobs come in one order, only where needed, and a second press finds nothing to do; pressed at once or later the parts are the same.
- Two real figures in Chrome, with Do it all for me first and then Split it for me, against the same without the step: 9 parts and 9, 11 parts and 11, the same parts and the same kind of cut for each, within 2 mm in size, and nothing found by the check before printing in either. 28 and 45 colour lines were made even, 434 and 1,430 specks cleaned, and the figures have 24 % and 21 % fewer triangles, with nothing moved more than 0.02 mm.
- A first version was worse than no step: claws came off one by one, a shell and a tail were cut flat. Three causes, each with a test now: repainted skin read as the face of an earlier cut, a kept choice that left those triangles out, and a plan that went by the changed triangles. The plan is now made on the model as it was before its colours were fixed and it was made lighter.
- Together with the connector sliders and the Print tab: after the step a chosen connector is seen through the model and its slider works; Undo takes back the slider alone and the whole step at once; a split with both opens again as it was; a brace is worked out again when the connector of its shell changes. After opening again Undo goes by the cuts and the step, not by single slider changes, as for every split.
- The shell of the second figure gets its brace after the step with the same result as without it: 366 mm² that shows lies nearly level in both.
- The parts of both figures are the same after joining the sliders and the Print tab as before.
- Time, on a computer that did other work: with the step 428 s against 295 s, and 670 s against 609 s, from opening to the finished check. On a quieter one, with the step only: 162 s and 331 s, of which the step itself 19 s and 46 s. What is known of the model from before the step, or after it, is no longer worked out again.
- Whole suites after joining: mesh and defaults 767 of 768, splitter 238 with 3 skipped, 82 browser tests. The one that failed compares two times (`colourSeam.test.ts`, 400,000 triangles, against 1.25 times the time without smoothing) while two suites ran side by side; its file run alone passes, 21 of 21.
- Not tested: a real print. A surface that passes through itself is shown and can be cut, but not repaired. A stripe thinner than about one and a half triangles stays as it was.
