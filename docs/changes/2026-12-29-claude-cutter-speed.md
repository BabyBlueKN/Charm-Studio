## Changelog

### 2026-12-29 Words and shapes get their cutter sooner

- The pages for words and for picking a shape build the stamp, the cutter and, if you want one, the handle while you look at the preview, as the picture page does. Nothing is added to the design before the button is pressed.
- After a look of two seconds, the first cookie of a visit is there about 1.4 seconds sooner for words and 0.9 seconds sooner for a shape. The cookies after it gain 0.4 and 0.2 seconds. Pressed at once, there is little to gain.
- No size of the cookie standard was changed.

## Test results

### 2026-12-29 Words and shapes get their cutter sooner

- New browser tests (`head-start.spec.ts`): a simple shape, a ready-made cookie and a name are built before the button is pressed and are no part of the design until then.
- Measured in Chrome on GitHub's computers, the app before and after in turns on the same machine, four times each, 128 pairs. Middle change of the time from the choice to the parts in 3D, the look not counted. After a look of two seconds: words 1.40 s sooner in a fresh browser (12 of 12 quicker) and 0.39 s in the same visit (12 of 12); shapes 0.91 s (20 of 20) and 0.24 s (18 of 20). Pressed at once: words 0.17 s (8 of 12) and 0.07 s (9 of 12); shapes 0.03 s (13 of 20) and 0.16 s (16 of 20). The parts had the same volume and size before and after in every case.
- Tried and left out, because it made nothing quicker or made ready-made shapes on the start page slower: getting the picture workers ready on the start page, and beginning the solids of a picture while its lines are still checked.
- Not measured on the owner's computer. The phone is not changed.
