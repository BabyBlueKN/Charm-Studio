## Changelog

### 2026-12-27 - 3D Splitter - Split it for me finds parts by shape and colour

- For a figure of several large colours that fits the plate, the plan now also uses the shape: seams lie in grooves, and things of one colour that a person would name apart (arm and bodice, two hands, collar and dress, feet) are parts of their own with real names. Colours still keep hair with its braid, a striped sleeve or a flower whole, and eyes keep all their lashes. A row of buttons stays on what it is sewn to.
- **Fewer parts / More parts**: a slider over the plan that shows the true number and changes the coloured preview at once. Parts that were renamed, unticked or changed by hand stay as they are, and so do parts that are locked or were put right under "Go over the parts". Undo takes one move of the slider back.
- **Split a part further**: one part, or the body, is split along its next best line. It can be undone, and it says so when there is no natural line.
- Figures of one body colour, figures too large for the plate and all kept splits come out as before. `splitterDefaults.shapeParts.on` switches the new plan off. The cutting itself is unchanged.

## Test results

### 2026-12-27 - shape and colour parts

- **Six private figures, 150 mm tall, in Node.** Parts before and after (at most 12 before, at most 16 after), seconds for the plan in brackets: 11 (90) to 16 (31 to 64), 10 (119) to 13 (79 to 116), 9 (61) to 12 (28 to 67), 12 (87) to 16 (32 to 74), 13 (70) to 16 (38 to 62), 12 (47) to 14 (20 to 33). The PC was shared, so times are rough. All twelve eyes have all their lashes; hair with its braid is one part on all six. Worse than before on one figure: a small gem on a tiara stays on the hair.
- **One whole figure cut from the new plan**: 14 parts, no open edge on any, the volumes add up. Nine parts have a connector of their own; a forearm and three small flowers had no room for one.
- **Switched off**, the plans of two figures are the same byte for byte as before.
- **A fault found on the way and mended**: an eye that was not ticked fell off as a crumb, because the face did not hold it. Now what lies on a part goes with it, as in a plan by colour alone.
- **Unit tests**: 9 for the engine (made-up solids) and 13 for the plan (two made-up dolls), 2 for the names of long gloves. Whole suite in three parts on a fully loaded PC: 3,898 passed, 9 failed. All nine were in seven files; run again alone, two of them passed at once, one passed with room for its speed limit, and four passed when a private copy had more time (they stop at 60 or 120 s).
- **Browser**: 41 of 42 tests in seven files passed (shape-parts, many-colours, clean-split, ready, fit-test, self-check and own-support, and the tests of model-split about plans and parts), with keyboard, both themes, 768 to 1440 px and axe for the new list. The one that fails, "a plan takes the gaps of the test for all its connectors" in fit-test, fails at the same line with the sources from before this change: one cut takes longer than its 200 s on this loaded PC.
- After merging main with "Go over the parts": 94 tests in the eleven files both touch passed.
- Typecheck and lint clean. NOT TESTED in print.
