## Changelog

### Print: no slicer support by itself, and a check for parts that cannot stand

- The app no longer chooses Bambu Studio's automatic support for a split figure or a list of files. "Support" starts at "None"; a person can still pick Bambu Studio's. With our own support chosen, Bambu Studio's does not fill in the rest, and the page says so. A part with our own support keeps it when it goes into "Print several files", also with "None" there.
- Before a file is saved, a part is named that stands on a tip or has a thin neck under a heavy top. The first press on Save only says so; "Save anyway" saves. A part that is only tall for its foot does not stop Save: it gets a quiet mark, with a joined foot to add.
- Each has its ways out in one line: "Turn the part" looks for another way up on which it stands, "Our support" where that can hold it, "Cut it" last. In "Print several files" also "Lay it as before".
- "Look at these" no longer adds the slicer's support to a figure. For a design its button now says whose support it adds.

## Test results

### Parts that cannot stand while they print, 2026-12-29

- `packages/bambu3mf/test/safe.test.ts` (5): a part 99 mm high on the end of a tail and a band on two thin tips are named; a block, a skirt, a low piece, a figure on two feet and the tail turned over are not. `packages/bambu3mf/test/figure.test.ts`: our own support without the slicer's. `apps/web/src/export/saferWay.test.ts` (5): turned off its tip and back. `apps/web/src/print/standWords.test.ts`: what stops Save. `apps/web/src/export/sheetParts.test.ts`: our own support stays with a part in the list. Browser: `apps/web/e2e/print-files.spec.ts`.
- The limits come from two real prints that failed on tree support. The other numbers are careful guesses. No print has shown yet that a part turned this way succeeds.
