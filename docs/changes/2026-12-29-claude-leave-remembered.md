## Changelog

### Wrong colours: what you leave stays left

- "Leave" in "Find wrong colours" is kept with the model: a place that is right as it is is not named again when the model is opened another time, also at another size. Turned or stretched in the 3D Editor, the model is looked at anew.
- "Fix colors" says when it left the color lines as they were, because moving them would have folded the surface. The colors are cleaned all the same.
- Fix takes the soft edge of the picture round a place along, up to 1.5 mm wide (before 0.5 mm), so that no faint ring stays. A third color beside the place, such as a ribbon, is left alone.
- "Find wrong colours" no longer names slivers along a groove that are thinner than a printed line (0.42 mm). Most of them only made a ragged edge.

## Test results

### 2026-12-29, what you leave stays left

- New tests: a left place is kept with the model and goes along to another size; damaged ones are left out and the model still opens; a model kept before opens as it did; the sentence about lines that stayed.
- The measures of Fix and the share of one shade are in the defaults now; a color step kept before that is read and made as it was.
- Fix: a patch that fades out over 1.8 mm leaves a ring that differs by 9 at most (red, green and blue together; before 34). On private figures the rings round places in brown hair are nearly gone; on a red apple a thin broken ring stays.
- Slivers: on seven private figures, as opened and after "Fix colors", 35 of 114 named places fell away. Seen in pictures: most only drew a ragged edge beside a groove (around the hearts of three flowers, in the slits of a sleeve); about six were real but faint edges of color, which are no longer named.
- "Even out wide surfaces" in Chrome on an RTX 2060 SUPER, slider dragged from end to end: 60 pictures a second at 525,850 and at 1,109,400 triangles, the longest 33 ms. Opening the tool took 20 s and 48 s.
- A yellow patch in brown hair that touches an orange or a beige ribbon: Fix takes nothing off the ribbon (before this fix 5.85 mm2). On private figures a blue band no longer loses a bite of 7 mm2, and the purple beside a toe stays. The other way round, a short end of one blue streak on yellow hair stays, as it is another blue that goes on.
