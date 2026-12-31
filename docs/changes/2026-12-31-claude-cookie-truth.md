## Changelog

### Cookie sets show what the stamp leaves on the dough

- The preview, saved cookie picture and size comparisons use the finished face. A stamp mirrored apart from its cutter has a separate warning and a button to mirror the cutter.
- The picture editor remembers which text pieces were mirrored. With mixed directions it names the backward pieces. Older files have no record of those edits. Only designs with mirrored text need version 36.
- A small closure no longer hides a bigger one or a place where dough gets pressed flat. The preview includes pockets sealed by the handle support. Broken joins and lost holes get their own warnings.
- Giving pieces the same depth leaves other pieces alone. The inspector warns about a cutting edge below the standard and keeps the chosen size.

## Test results

### COOKIE-TRUTH on 4e051e280 and local origin/main 0e632852e

- Reproduced all nine cases with invented shapes before the fixes. See `cookieTruth.test.ts` and `saveShapes.test.ts`. The F stem missed 51 mm² in the preview, the small closure hid a warning, and the depth button changed 3, 2, 1 mm to 3, 3, 3 mm.
- Compared the complete ordered face arrays, including all coordinates and holes, for the stamp and cutter of an F, square, rectangle, square ring, two bars and cross. All six SHA-256 values matched both original checkouts exactly.
- On the first run at 4e051e280, alternating the old and new preview functions for 61 rounds in one Node process gave medians of 48.74 and 48.62 ms per six fresh previews. This measures the worker calculation with cloned inputs, excluding browser drawing and transport.
- On an isolated copy of 0e632852e, the two new regression suites had 11 failing cases before the fixes. With the patch, all 27 tests across those files and partNotices.test.ts passed. On the assigned branch, 77 tests passed in those three files plus cookiePreview.test.ts, cutterGaps.test.ts and design.test.ts.
- The mirrored F had some backing outside its opening after Flip picture. After Mirror the cutter, none lay outside. The warning returned on Undo. Saving and reopening a mirrored letter kept its warning. The depth fix gave 3, 3, 1 mm. A 0.20 mm edge stayed at 0.20 mm.
- Typecheck passed. Lint found 16 errors in the unrelated local zz-readA.ts. Excluding that file, ESLint reported no errors and 10 existing warnings. The full four-package run is unverified. The goat artwork test exceeded its 120-second limit and passed separately with a longer limit in the temporary copy.
- The mirror check compares how the two linked parts face, including their groups. It is not a physical fit test. Older designs have no record of individual letter flips. No end-to-end browser timing was taken.
- No manufacturing dimensions, printer settings or export rules changed. Native checks, slicing and physical tests were not run. Independent review is pending.
