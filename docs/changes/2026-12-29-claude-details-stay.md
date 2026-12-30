## Changelog

### Fix colours keeps small details and holds its lines (CX-86)

- Fix colours took small painted details for specks: a black button of 0.6 mm on yellow and a stripe of 0.2 x 10 mm were gone. A small patch that stands out from the colour around it now stays just as it is. By itself only this goes: a dot under 0.04 mm2, a single triangle of another colour on a model painted by triangles, a patch that hardly differs from the skin beside it (also where that lies just between two colours of the list), and the blend between two colours.
- What is kept because it could be meant is listed under **Touch up colours**, Find wrong colours, as "small spots": each with a picture of now and without it, to clean away or to keep. Pairs, such as two eyes, are not listed.
- A colour line is checked both ways once it is laid. It lies no further than 0.2 mm from where it was painted, nor that from it. On triangles with sides over 0.4 mm the limit is one side of a triangle, as the teeth there are the triangles themselves. A long line that goes too far in one place stays as painted there and is even everywhere else: for one tip the whole edge of an iris had kept its teeth.
- Paint put on by hand stays on every triangle that is still the same after a cut, however small it is.
- The file for printing keeps small details in their own filament. Before, all patches below 2 mm2 took the colour around them without a word. **Paint** now says how many details are finer than the chosen nozzle draws; they stay in the file.
- Such a detail prints in its own colour: from 0.04 mm2 on, that colour is in the list of **Paint**, however large the model is, also where no two triangles of a file share a corner. A lone black button of 0.8 mm2 on yellow had come out red. It takes a free place only, never that of a larger colour, and Paint tells of one that found none. What has no filament takes the one around it, never just the one that covers most of the part.
- **Paint**, a click on an area of one colour: a click on a small button paints the button, and one beside it leaves the button as it is.
- Nothing is brought into a groove beside a small or thin detail that stays: a thin dark edge round a lip had grown over the red up to the groove behind it.
- A colour line is made even too where one small spot beside it would lose too much: the spot stays as it was, not the whole line. The edge of an iris had kept its teeth.
- A small detail that touches the face of a cut stays in the file for printing too.
- Stripe no longer reports a change where the skin already had that colour.
- Designs that were saved before open as they did: a step without the new sizes is made as before.

## Test results

### 2026-12-29, small details (CX-86)

- New: `packages/mesh/test/smallDetails.test.ts`, `apps/web/src/split/smallColour.test.ts` (nine of its ten cases failed on the version that was reviewed first), `apps/web/e2e/small-spots.spec.ts`, and cases in `paintWork.test.ts`, `palette.test.ts`, `ready.test.ts` and `straysWork.test.ts`. Three of the cases for paint were run on the code from before and failed there; the cases for specks and lines hold what the old sizes give beside the new ones.
- NOT TESTED in print: how small a detail a nozzle of 0.2 or 0.4 mm still shows.
