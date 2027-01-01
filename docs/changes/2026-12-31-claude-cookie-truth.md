## Changelog

### Cookie sets show what the stamp leaves on the dough

- The preview, saved cookie picture and size comparisons use the finished face. A stamp mirrored apart from its cutter has a separate warning and a button to mirror the cutter.
- The picture editor remembers which text pieces were mirrored. With mixed directions it names the backward pieces. Older files have no record of those edits. Only designs with mirrored text need version 36.
- A small closure no longer hides a bigger one or a place where dough gets pressed flat. The preview includes pockets sealed by the handle support. Broken joins and lost holes get their own warnings.
- Giving pieces the same depth leaves other pieces alone. The inspector warns about a cutting edge below the standard and keeps the chosen size.
- With "Flip picture" off, the outline lies round the picture on the pages that draw both: replacing a picture, and a picture or words on the phone.
- The words page is never empty. The letters stand there until their cookie is known, and also when it cannot be made. While you type, the last cookie stays.
- Many small pieces left out of a stamp are one note with their number. Its button gives each the depth of its neighbor.
- A heart or a circle that is mirrored apart from its cutter still fits it, so nothing is said there.

## Test results

### COOKIE-TRUTH on 4e051e280 and local origin/main 0e632852e

- Reproduced all nine cases with invented shapes before the fixes. See `cookieTruth.test.ts` and `saveShapes.test.ts`. The F stem missed 51 mm² in the preview, the small closure hid a warning, and the depth button changed 3, 2, 1 mm to 3, 3, 3 mm.
- Compared the complete ordered face arrays, including all coordinates and holes, for the stamp and cutter of an F, square, rectangle, square ring, two bars and cross. All six SHA-256 values matched both original checkouts exactly.
- On the first run at 4e051e280, alternating the old and new preview functions for 61 rounds in one Node process gave medians of 48.74 and 48.62 ms per six fresh previews. This measures the worker calculation with cloned inputs, excluding browser drawing and transport.
- On an isolated copy of 0e632852e, the two new regression suites had 11 failing cases before the fixes. With the patch, all 27 tests across those files and partNotices.test.ts passed. On the assigned branch, 77 tests passed in those three files plus cookiePreview.test.ts, cutterGaps.test.ts and design.test.ts.
- The mirrored F had some backing outside its opening after Flip picture. After Mirror the cutter, none lay outside. The warning returned on Undo. Saving and reopening a mirrored letter kept its warning. The depth fix gave 3, 3, 1 mm. A 0.20 mm edge stayed at 0.20 mm.
- Typecheck passed. ESLint reported no errors and 10 existing warnings. The full four-package run is unverified. The goat artwork test exceeded its 120-second limit and passed separately with a longer limit in the temporary copy.
- The mirror check compares how the two linked parts face, including their groups, and since the review whether the turned outline still goes into the cutter. It is not a physical fit test. Older designs have no record of individual letter flips. No end-to-end browser timing was taken.
- No manufacturing dimensions, printer settings or export rules changed. Native checks, slicing and physical tests were not run. Independent review is pending.

### COOKIE-TRUTH-2, the three points of the review

- An F with Flip picture off: 44 of its 96 mm² lay outside the outline as the preview answers it, 0 in the direction of the picture, for the cutting edge as well (`pictureWay.test.ts`). Looked at on the page that replaces a picture, before and after.
- Words page (`cookie-walk.spec.ts`, `cookiePreview.test.ts`): with an answer that never comes, one that fails and one that comes, letters or a cookie are always drawn. The browser test fails on the pages as they were.
- 14 small pieces, seven beside a 3 mm block and seven beside a 2 mm block: one note and one line under Check, before 14 of each. The button gives 3 and 2 mm, nothing is left out after it, and one Undo takes it back. A locked piece stays as it is and does not hold up the others.
- A mirrored heart and circle give no cutter warning, an F does. The search for a larger cookie compares the closed space where the picture has it: before, it offered 5% where only 10% opens the space. The line about a thin edge follows inches.
- The new unit tests were run on the old files too, where each of them failed. No geometry changed: the six good sets keep every face point.
