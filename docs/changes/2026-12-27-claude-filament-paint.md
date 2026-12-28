## Changelog

### 2026-12-27 - Paint with filaments in the 3D Splitter

- "Paint with filaments" in the tool bar, before and after a split: every colour gets a real filament, out of all there are or out of one's own, and "Paint with these filaments" shows the model as it will be printed, solid areas without shades in between. "Original" and "As printed" switch between the two, together and apart, also in the six small pictures. Silk, matte and see-through look different.
- All filaments: the best match and three more, with brand, name and how near in words ("very close", "a bit darker"). "Prefer Bambu" puts a Bambu filament first while it is reasonably near, and shows a much nearer one of another brand beside it. PLA comes first.
- My filaments: "Match automatically" takes the nearest one of the inventory. What has nothing near enough is marked "Not in your filaments", with the nearest one at home, and is on the buying list, with grams once they are known. A roll that will not last says so. Colours that end up on one filament are said in one line.
- By hand: a part, an area of one colour, a brush that stays inside the lines, or a stripe, with any filament. Each step can be undone. Automatic matching never changes what was painted by hand; "Start again" lets go of it.
- "Use one fewer" joins the two filaments that are hardest to tell apart, and shows which.
- One choice for the whole app: the Print tab, the assembly sheet, the assistant and the saved project use what is chosen here, and the other way round. Paint goes along through later cuts, with the support that is joined to a part, and is kept with the design. Older splits open as before.
- On a phone in the computer layout the 3D Splitter has the model above and the panel below, instead of one over the other.
- Matching knows all plain PLA of Bambu Lab, prefers a plain filament to a silk one of nearly the same colour, and says "more orange", "pinker" or "more purple" where that is what one sees. White stays white: small white areas such as the white of the eyes are not lost to a pale colour beside them.
- In "As printed" the chosen part is no longer tinted blue. A large model says "Painting…" until its colours are there.
- Spools of several colours, rainbow and marbled ones are no longer suggested for one plain colour.
- Small details keep their colour: a small solid spot that looks clearly different, such as the yellow middle of a flower or the colour of an eye, outlasts shade and specks when a model has more colours than are wanted. It never costs a large colour. Only for painting; cuts are as before.
- When our support cannot only touch a part, how it is held is now asked right above "Save the project", with both answers as buttons, and the answer goes on with saving. It stood at the top of the panel, out of sight.
- Painted parts keep their paint when a cut is corrected with "Cut again".
- An area, a stroke or a stripe painted on the whole model is also printed after a split, without choosing "Like the model".
- A chosen filament that is not in the list any more is named, and another one has to be chosen before the model is saved. Nothing takes its place in silence. With "Match automatically" off, colours without a filament ask for one in the same way.
- Colours that were left out and later painted over no longer keep a model from being saved.
- "Done" and "Print it" wait until all strokes are painted. When one could not be painted they say so and stay open. The filament settings wait too while strokes are being painted.
- Paint on the whole model has no gaps any more where a plan smoothed the seams, and is the same after Stop, Undo and Redo.
- Paint lies over the clean colors: cleaning never changes a painted place, and a streak that is cleaned away needs no filament. The view, the plates and the file show the same.
- A colour that was left out counts everywhere for the filament it really takes: in the check for missing filaments, in the view "As printed" and in the file.
- "Cut again" is refused, with nothing changed, when more than 254 filaments are painted on what would be cut again.
- "My filaments" matches by itself with spools of one plain colour only; others can still be chosen by hand.
- No special plastic is matched by itself (high temperature, with fibres or wood, foaming, glowing): it wants other settings than the plain ones beside it. It can still be chosen by hand.
- "Colour by part" and "As printed" switch each other off.
- The 3D Editor shows a painted model in the same filaments, before and after a split, and prints with just these. A repaint goes over, Undo there takes it back in the 3D Splitter too, and a model that is resized or turned there keeps its paint.

## Test results

### 2026-12-27 - Paint with filaments

- Whole unit suite in four parts, from the project root: 4452 passed, 13 skipped, 1 failed. The one is `packages/mesh/test/pull.test.ts` (a hook under an ear): it ran out of its 60 seconds while the computer was busy, does the same on dfe1c1b6 without this change, and passes here in 65 seconds with a longer limit.
- `worker.body`, `worker.claws`, `worker.shell`, `worker.sizes` and `worker` failed in earlier runs that were started inside `apps/web`, where the project settings (60 seconds for each test) are not read. From the project root all 14 worker files pass: 89 passed, 3 skipped.
- Browser, `paint-filaments.spec.ts`: 8 of 8 passed (both lists, both check boxes, before and after a cut, by hand, Undo, light and dark, 390 to 1440 px, axe). Painting by hand once failed because the light of the pointer hid the new colour; after the fix it passed 4 times in a row.
- Browser, neighbours (run before the last two small changes to the view): print-tab, six-views, my-filaments, panel-heights, touch, many-colours, own-support, split-walk and the colour tests of model-split pass. Four failed at first: panel-heights for a button too many (removed), one of model-split whose expectation changed on purpose (the kind of filament is now kept with the design), and two of split-walk, which pass on a fresh server.
- Six private figures, whole and split: the panel opens in 0.9 to 2.6 seconds on the whole ones, and faces, eyes and flowers stay recognisable. They need 9 to 12 filaments. With 12 colours at most, shade goes before small details since the change of 2026-12-28: the yellow middle of a flower and the colour of the eyes are back on the figure that had lost them.
- Bambu Studio command line: a whole painted figure (11 filaments) and a split one (3 plates) were sliced for a Bambu Lab A1 with the result Success, each in the chosen filaments. The whole one was saved before the last matching rules. Nothing was printed.
- After merging main (f35d2a37), 2026-12-28: typecheck and lint clean, 150 of 150 tests in the files touched, `paint-filaments.spec.ts` 9 of 9, one of them new (its setup missed a click in the first run). Whole suites run on GitHub.
- After an independent review, 2026-12-28: a failing test first for each point, then the change; tests in `spools`, `inkChoice`, `handPaint`, `partColour`, `byHand` and `recut`. `paint-filaments.spec.ts` 9 of 9, now without the extra choice after a cut.
- After a second review, 2026-12-28: paint goes straight from the old parts onto the new ones after "Cut again", not by way of the joined part. On a coarse test ball 10 % of the red was lost after cutting twice, now under 4 %, and nothing is left without paint. Tests in `inkChoice`, `recut`, `paintWork` and `byHand`.
- Paint through a plan, 2026-12-28: a coarse test ball painted all over showed colors of its file on 22 % of its surface once the seams were smoothed; now on none. `recut` cuts it with Stop, Undo and Redo, also when it is cut again; `quick-preview.spec.ts` checks that "As printed" makes way for the preview and comes back.
- Together with clean colors, 2026-12-28: two tests in `worker.colours` (paint over a streak, in the view and in the file; no filament for a streak that is gone) and one in `recut` (switch, Undo, Redo, Cut again, Stop). Each was seen failing with the code it guards taken out.
- Together with the shared 3D space, 2026-12-28: five tests in `sharedModel.test.ts` (there and back before and after a split, a reload, Undo on both sides, resized, two filaments of the same colour, a stroke still being painted). All five fail without the new hand-over. `paint-filaments.spec.ts` has one more test that goes between the two tabs.
- After an independent review of the hand-over, 2026-12-28: five more tests in `sharedModel.test.ts`, each seen failing first: 40 repaints leave no unused filaments, a design full of filaments stays as it is, another filament of the same colour after a reload, one colour without a filament, and filaments of parts painted by hand when a changed shape is taken over.
- Merged with "one Undo for a whole split", 2026-12-28: a new test in `sharedModel.test.ts`, seen failing first: filaments chosen before and after a split are steps of their own, and the split stays one step between them, also after a reload. Before the correction the split took the filament step before it along, and Undo left the parts cut.
- Merged with the Delete button, 2026-12-28: a new test in `sharedModel.test.ts`: a deleted part takes its filament out of the 3D Editor, and Undo brings part and paint back, there and after a reload too. The paint test in `recut.test.ts` now expects the untouched model after Undo of a split, as what was made smooth for the split belongs to the same step.
