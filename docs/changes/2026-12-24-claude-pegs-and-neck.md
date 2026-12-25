## Changelog

### 2026-12-24 - Stronger pegs on thin ends, and pins that make way (CX-65)

- **A thin end gets the largest square peg its wall allows** (peg layout 8). Before, the peg was a third of the width of the face, and was looked for with more room than it needs. On the thinnest neck of a real figure: 4.5 x 5 mm instead of 3 x 5 mm.
- **Round pins make way for a peg beside them.** Pins between two parts were placed first and could take the room of a peg on the other side of the same wall. They are now placed after it where that makes the peg larger and leaves the pins as many and as large.
- **The cut through the groove of a shell takes off the last thin flakes it leaves** (cleanup 14), only where the check before printing would name them.
- **A part that nothing holds the usual way is also tried lying flat** on a support of ours, as the ring round a shell. "Best looking", "Simple" and "Strong" then have a way for it.
- New splits only. A split kept before is made again with the pegs and cuts it had. Not tested in print.

## Test results

### 2026-12-24 - Pegs and the neck (CX-65, branch `claude/pegs-and-neck`)

- Two real figures at 150 mm, before and after. 9 parts: tail to its tip 3 x 5 to 4.5 x 5 mm. 11 parts: tail to shell 6.5 x 4.9 to 6.5 x 6.5 mm, the lower pin of the shell 13 mm higher, both pins 6 x 6 mm as before. 12 parts: every peg as before. All parts closed and in one piece, also with their pegs and holes. As cut, only the body of the second figure changed (0.24 mm3 of flakes taken off); every other part is the same to the last bit.
- The check before printing names nothing any more on the second figure (two thin edges before). On the first it still names the mouth, which goes in past 4.4 mm, as before.
- Splits kept before (cleanup 13 and earlier) made again: 11 of 11 and 9 of 9 parts the same to the last bit. Peg layouts 5 and 7 give the same parts as the code before on both figures.
- The ring of 12 parts lies flat on 9.2 g of support of its own and stands by our reckoning, when "Best looking", "Simple" or "Strong" is chosen. Left as it is, the app still says that it could fall over.
- Not cured: short teeth on the seat of the shell, a fin of 0.1 mm on the edge of one eye (the same cure would make a hole there), and ragged bits under 1 mm where a flake was taken off.
- New unit tests on shapes made in the test: `snugPeg.test.ts` (6), `flakes.test.ts` (2), one in `holding.test.ts`.
- Unit tests: `packages/mesh` and `packages/defaults` 908 of 909 passed; the other one, a time limit in `rough.test.ts` (4.1 s, limit 3 s, with other work running), passed when run alone. `apps/web/src/split`: 363 passed, 3 skipped as they are without their switch. Typecheck and ESLint of the changed files are clean.
- Browser (Chrome): `clean-split`, `draw-curves`, `join-sliders`, `magnets`, `model-split`, `parts-check` and `print-ways` pass, and both real figures are cut in the app.
- **Fails:** `own-support.spec.ts`, 3 of the 5 tests that ran ("a shell stands up with a brace", light and dark, and "a model made ready keeps the brace of its shell"; the rest of that file was not run). The first fails the same way on the code before this branch, and passes there with the clean cut through the groove of a shell switched off (cleanup 14, `claude/clean-cuts`): the small made-up shell then gets the tilt instead of its brace. The shell of the real figure keeps its brace. Not fixed here.
- Nothing was sliced or printed.
