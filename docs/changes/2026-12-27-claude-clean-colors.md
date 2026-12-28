## Changelog

### 3D Splitter: clean colors on every part after a cut

- Streaks of the neighbor's color beside a cut, and the mixes between the two, take the part's own color. A mark that goes takes its blurred rim along. This works on both sides of the cut.
- A part that is really one color becomes exactly that color all over. Real details stay: eyes, flowers, stripes, brows, blush, earrings, buttons, a shine and colors that run softly into each other. An area that stands free of the cut stays; so does one of which nothing says whose it is, and that one is named under the switch.
- One switch, "Clean up colors after cutting", in the step Cut. It is on for new splits, works at once on a finished split without cutting again, and is remembered. Undo takes it back.
- The list of parts shows the colors of each part. With the drop, a part of several colors becomes a single color, and back.
- What stands out of a part in a neighbor's color (an earring, or a lash the cut left) is not painted over. It is named under the switch.
- The view, the choice of filaments and the saved project all use the clean colors. The shape is not touched.
- While it works, the view says "Cleaning colors…" with a Stop. Stop shows the parts as they were cut, for this model only.
- Splits saved earlier open as before, with the switch off.

## Test results

### Clean colors after a cut (2026-12-27)

- Engine: 21 tests, among them a dark rim with pale mixes, a speck beside the cut, a mark with a blurred rim, a button in the same color, a two-colored flower, blush, a soft run of colors, an uneven one-color part and a part cut twice. Six are for real details and remains: the brown of an iris the same in both eyes, a thin sheen, the shine of a gem, a piece of unknown owner that stays and is named, brightly lit skin on lash tips, a streak with a darker tone round it. Every one also checks that no face is left without a color.
- App: tests for the worker (4), the page (9), the saved recipe and the choice of filaments.
- Browser test `clean-colors.spec.ts`: light at 1440 px, dark at 768 and 1024 px.
- Nothing was printed.
