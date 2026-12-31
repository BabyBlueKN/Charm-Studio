## Changelog

### 2026-12-30 Six small repairs

- **Words that would come out backwards are said.** With "Flip picture" off, a stamp with words prints a cookie on which they read backwards. That was only a small line under the switch. Now a plain warning with a "Flip the picture" button stands beside the switch, in the Check step, on the Print page and everywhere the files are saved, also for STL and STEP. Nothing is flipped by itself, and the standard is as it was.
- **A design that is changed while STL or STEP files are made:** the message now says that the change is not in the files.
- **A number typed right after saving settings under a name is no longer lost.** On a slow machine the focus of the finished name box came a moment late and took the person out of the box they had gone to meanwhile.
- **The check after a cut names a small hole.** Where a peg or its pocket breaks through the skin in a hole of 0.6 to 3 mm round, it says "The joint broke a small hole through the skin here." It was taken for a crease and not told. The warning that a small part was cut beside its line now also comes when a wide gap was chosen for the joint. No cut is made differently.
- **The check of exported files** reads the slicer version from the G-code itself instead of writing down the one that was wanted.
- **The local link to assistants** refuses a message that is too long while it is read, not only after it.

## Test results

### 2026-12-30 Small repairs

Every fault had a test that failed before the repair: `state/saveShapes.test.ts` (7) and `e2e/words-backwards.spec.ts` (2, with axe) for the words and the late change, `tools/bambu/slicedBy.test.ts`, `tools/charm-mcp.test.ts`, `e2e/print-settings.spec.ts` ("a number typed right after saving settings under a name…"), `cutCheck.test.ts` (2 new of 19) and `split/model.test.ts` for the words of the hole. `tools/bambu/check-export.ts` with the installed Bambu Studio: two settings files and five exports pass, version 02.09.02.65 read from the G-code of each.

Looked into and left: a height for one edge of a shape and the wished size of an import are fields of the file format that nothing in the app can set or reads, so nobody loses anything.

Not seen by the warning: letters inside an imported picture are only lines. No print was made for this change.
