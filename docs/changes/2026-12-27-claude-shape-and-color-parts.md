## Changelog

### 2026-12-27 - 3D Splitter - Split it for me finds parts by shape and colour

- For a figure of several large colours that fits the plate, the plan now also uses the shape: seams lie in grooves, and things of one colour that a person would name apart (arm and bodice, two hands, collar and dress, feet) are parts of their own with real names. Colours still keep hair with its braid, a striped sleeve or a flower whole, and eyes keep all their lashes. A row of buttons stays on what it is sewn to.
- **Fewer parts / More parts**: a slider over the plan that shows the true number and changes the coloured preview at once. Parts that were renamed, unticked or changed by hand stay as they are, and so do parts that are locked or were put right under "Go over the parts". So do a connector, its gap or a seam chosen for one part; the gaps of a fit test go to every new part. Each press of a button or a key, and each whole drag of the slider, is one step of Undo.
- **What the list shows is what is cut**: Cut waits until the list of the number asked for is there, and every part in the list is cut, also with more parts than "Parts, at most" or beside parts that were cut off before.
- **Split a part further**: one part, or the body, is split along its next best line. It can be undone by itself, without losing what was done to other parts since (a locked part has to be unlocked first), and it says so when there is no natural line.
- **No large piece comes loose without a word**: the inside of a head that hung on the body by the neck alone now stays on the part it hung on, and comes off with it. This is so for new cuts (cleanup 22); kept ones are made again as they were. When the first cut leaves such a piece all the same, the part is cut once more together with it. Only where the piece is more than twice as large as the part, or that second cut does not work, it is named "Loose piece" and said after the cut.
- The last part on a piece that came loose takes all of that piece: before, a scrap no part of the plan was stayed behind and was held by the parts round it.
- **Fewer seams in bare skin**: a strip of skin that lay on the end of a sleeve goes to the arm, so that the seam runs where the colours meet; arms whose hands touch are one part, until more parts are asked for.
- **A part whose straight cut fails waits for the others** (new cuts): a glove under the hair was cut the older way while the hair was still on, and so locked the hair and five more parts.
- A neck in the skin of the face stays on the face, with no seam under the chin, unless more parts are asked for.
- A crumb of what was chosen, up to 4 mm long and under a hundredth of the part, is no part of its own any more (new cuts). The claws of a foot stay.
- The list says **Takes the underside along** where a hem cannot come off without skin that shows only from below.
- Figures of one body colour, figures too large for the plate and all kept splits come out as before. `splitterDefaults.shapeParts.on` switches the new plan off. 
- **A cut that still catches tries another way out** (new cuts). What was cut is looked at as the check of the parts does it; before, a hook of under 1 mm on the hair held the hair band and the face as well.
- **A small part with a tapered seat no longer runs out of memory on a large figure**: every size of the seat that was tried stayed in memory until the last one. The shapes are the same as before.
- **A cut of a large head no longer runs out of memory** (new cuts) while it looks for what catches: small bits no longer each carry a copy of the whole list of shapes they were made of.
- **What comes loose with a part stays on it only when the part still comes off.** Where the two together would hook behind a part that is off already, the piece is a part of its own, and that is kept with the split.

## Test results

### 2026-12-27 - shape and colour parts

- **Six private figures, 150 mm tall, in Node.** Parts before and after (at most 12 before, at most 16 after), seconds for the plan in brackets: 11 (90) to 16 (31 to 64), 10 (119) to 13 (79 to 116), 9 (61) to 12 (28 to 67), 12 (87) to 16 (32 to 74), 13 (70) to 16 (38 to 62), 12 (47) to 14 (20 to 33). The PC was shared, so times are rough. All twelve eyes have all their lashes; hair with its braid is one part on all six. Worse than before on one figure: a small gem on a tiara stays on the hair.
- **One whole figure cut from the new plan**: 14 parts, no open edge on any, the volumes add up. Nine parts have a connector of their own; a forearm and three small flowers had no room for one.
- **Switched off**, the plans of two figures are the same byte for byte as before.
- **A fault found on the way and mended**: an eye that was not ticked fell off as a crumb, because the face did not hold it. Now what lies on a part goes with it, as in a plan by colour alone.
- **Unit tests**: 9 for the engine (made-up solids) and 13 for the plan (two made-up dolls), 2 for the names of long gloves. Whole suite in three parts on a fully loaded PC: 3,898 passed, 9 failed. All nine were in seven files; run again alone, two of them passed at once, one passed with room for its speed limit, and four passed when a private copy had more time (they stop at 60 or 120 s).
- **Browser**: 41 of 42 tests in seven files passed (shape-parts, many-colours, clean-split, ready, fit-test, self-check and own-support, and the tests of model-split about plans and parts), with keyboard, both themes, 768 to 1440 px and axe for the new list. The one that fails, "a plan takes the gaps of the test for all its connectors" in fit-test, fails at the same line with the sources from before this change: one cut takes longer than its 200 s on this loaded PC.
- **After an independent review**: ten tests; the nine written for its points fail on the code before it (kept gaps and seams, new parts with the gaps of a fit test, all parts cut, cutting waits, the split taken back alone, one step for each press, Undo while a list is worked out, lashes of 217,800 triangles). The browser test drags the slider and steps back key by key.
- After merging main with "Go over the parts": 94 tests in the eleven files both touch passed.
- Typecheck and lint clean. NOT TESTED in print.
- **Loose pieces, five of the six private figures cut whole**: none left. Before, three of them had one of 1,410 to 5,346 mm3. On three of the five, one to seven parts are still held by a neighbour when pulled straight off, and thin edges remain: not ready to print without a look at the check. The sixth was not cut again yet; it had no loose piece before. 129 tests of the files touched pass on the merged code, among them a head that stays on its neck, and one too large for it that gets a name.
