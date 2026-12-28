## Changelog

### 3D Splitter: clean colors on every part after a cut

- Streaks of the neighbor's color beside a cut, and the mixes between the two, take the part's own color. A mark that goes takes its blurred rim along. This works on both sides of the cut.
- A part that is really one color becomes exactly that color all over. Real details stay: eyes, flowers, stripes, brows, blush, earrings, buttons, a shine and colors that run softly into each other. An area that stands free of the cut stays, and so does one that reaches further from it than a quarter of the size of the part, at most 6 mm, however small it is; so does one of which nothing says whose it is, and that one is named under the switch.
- One switch, "Clean up colors after cutting", in the step Cut. It is on for new splits, works at once on a finished split without cutting again, and is remembered. Undo takes it back.
- The list of parts shows the colors of each part. With the drop, a part of several colors becomes a single color, and back.
- What stands out of a part in a neighbor's color (an earring, or a lash the cut left) is not painted over. It is named under the switch. So is an area at a cut in the main color of any other part, or in a mix that is mostly of it, such as hair on a collar.
- Each named place has a row: its color, its name (a click shows it on the model) and **Clean this spot**. Only that place then takes the color around it, with its blurred rim and the specks right beside it. It is one step of Undo, is kept with the model, and holds after "Cut again", as it is known by where it lies.
- The view, the choice of filaments and the saved project all use the clean colors. The shape is not touched.
- While a plan is being cut nothing is cleaned and no choice of colors changes; the quick preview shows the colors of the plan. The finished parts are cleaned afterwards.
- While it works, the view says "Cleaning colors…" with a Stop. Stop shows the parts as they were cut, for this model only.
- "Cut again" gives a part's single color on to the part that takes its place, and to no other. Undo and a failed cut bring back what was.
- After a change of the colors nothing is saved or printed until the filaments fit them again, and layers that were sliced before no longer count as current. A left-out color that is gone no longer hides saving.
- Splits saved earlier open as before, with the switch off.

## Test results

### Clean colors after a cut (2026-12-27)

- Engine: 28 tests, among them a dark rim with pale mixes, a speck beside the cut, a mark with a blurred rim, a button in the same color, a two-colored flower, blush, a soft run of colors, an uneven one-color part and a part cut twice. Six are for real details and remains: the brown of an iris the same in both eyes, a thin sheen, the shine of a gem, a piece of unknown owner that stays and is named, brightly lit skin on lash tips, a streak with a darker tone round it. Three are for the distance: a stripe over flat skin up to 17 mm from the cut, a mark on a small part, and a thin shade far from every cut. One is for an area in the color of a part that did not lie beside it. Three are for a small stripe that runs away from the cut, a speck on a lash (far along the skin, but with the cut close behind it), and one named place cleaned by hand. Every one also checks that no face is left without a color.
- App: tests for the worker (5), the page (11, one of them for the time in which a plan is cut), "Cut again" with Undo and a cut that fails, filaments that no longer fit, the layers, the saved recipe and the choice of filaments.
- Browser test `clean-colors.spec.ts`: light at 1440 px, dark at 768 and 1024 px. A second one is for a named place: shown by its name, cleaned with the keyboard, undone, and still clean after the model was closed and opened again.
- Nothing was printed.
