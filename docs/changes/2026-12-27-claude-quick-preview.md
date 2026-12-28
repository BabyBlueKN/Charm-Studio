## Changelog

### Quick preview of a split

- "Split it for me" shows the parts of the plan at once as pieces that can be pulled apart, before anything is cut. The view says that edges and pegs are not final.
- Corrections in "Go over the parts" renew only the pieces they touch.
- "Cut it" makes the exact parts. Each takes the place of its preview as soon as it is ready, with a count such as "4 of 12 parts ready".
- Cutting a plan is one operation. Stop, a failure or closing the page during it leaves the plan and the model as they were: nothing is stored on the way, and what could be redone before still can. Stop is asked after every step of the cut. Before, the parts cut so far stayed or were stored, and the plan was gone.
- While one part is gone over or drawn on, the view stays close to it, also when its preview is renewed or put together.
- What is cut again keeps the colours of its plan, so that no two parts get the same one.
- Corrections on pieces that are pulled apart reach the surface that is seen, also where another part stood before it. On a closing face the app says that this is the inside of the part.
- A part that comes as several pieces is shown as several. The note says that the number of parts is not final either.
- The preview has the colours of the plan without touching the switch Colour by part, and the slider goes back to where it was when the plan is closed.
- Pulled apart, the parts lie free of each other, and the view goes back as far as it takes to show them all.
- From the moment that a plan is changed, no piece of the plan before is shown. This also holds while it is cut: a preview that was still being made for an older plan is not shown.
- The parts of a cut plan keep their numbers and colours when the design is saved and opened again, also after Undo and Redo. They are stored with the last step of the cut, with a version number of their own. Designs saved before have none and open as they did.
- Stop or a failure while parts are cut again no longer takes away what could be redone.
- The preview comes back when the pointer leaves a row of the list before the area of that row was drawn. Before, that area could stay lit in its place.
- A page closed while a plan is being cut lets go of the model from before the cut.
- The picture in the list of models is never one of a preview.
- A preview cannot be saved or printed, and the app says why.
- While the options of a connector are open, the areas of the plan are shown on the whole model as before, with the peg or pin over them. In a narrow window the note stands beside the tools and says the rest behind its "?".
- The rows of "Split it for me" show the size of the part and, on a line of its own, what you changed. Before, the line ran on under the buttons beside it. What a part saves is behind its "?".

## Test results

### Quick preview of a split

- Unit tests of the pieces, the preview, Stop with a real cut, Undo and Redo pressed during a cut, and the split state pass; type check and lint pass. The test of the one operation fails on the code before it.
- Two browser tests that failed on GitHub before pass on this computer: the preview after Stop, and the seam of a shell in the groove or on the rim. The second one found a fault: with the options of a connector open, the colours of the plan were almost gone.
- Measured in the app on four private figures of 440,000 to 740,000 triangles, one run each on a busy computer: the plan stands 70 to 124 s after the click, the preview 2.1 to 2.7 s after the plan. The page used 165 to 219 MB. A correction shows in the preview after 4.3 to 5.7 s the first time and 2.4 to 2.6 s the second time.
- Not reached: under a minute from the click, and corrections in 1 to 2 s. The time from the click goes into planning.
- Not measured yet: two of the six private figures. The browser tests of this change run on GitHub.
- The browser test of the colour plan puts the preview together before it looks at the face, and checks that no line of the list runs under the buttons.
