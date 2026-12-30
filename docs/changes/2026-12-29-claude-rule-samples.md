## Changelog

### 2026-12-29 - Test the limits of the check on your printer

- **Check before saving, Show all, Test the limits on your printer.** Ten small samples on one plate, each with a number and a short label, about an hour by the estimate here: parts that stand on 0.8, 1.5 and 3 mm², one of them with a joined foot, legs that begin in the air, and a thin neck and a slim post, each as usual and with care.
- The samples that may fall over print last, away from the others, each behind a small wall. One that falls is an answer and spoils nothing else.
- For each sample there is a short list to say how it came out. When a tip fell, the check gets stricter for that printer and filament, never looser. When "With care" came out better, Print says so beside it. What I learned lists the answers, and they can be forgotten there.

## Test results

### 2026-12-29 - Test the limits of the check on your printer

- `rulePiece.test.ts`: ten closed samples of one piece each, on the plate, tips as large as they say, each tip with a wall on all sides and more than 74 mm from the other samples. `ruleTest.test.ts`: in the file the tips are an object of their own that comes last, for the A1 and the X2D. `rules.test.ts` and `ruleTest.test.ts`: what is kept, a limit that only gets stricter, when care counts as better, the words. `one-check.spec.ts`: the file with its samples, an answer and what it changes. The app's own check names each sample as it should: 1 and 2 under the limit, 3 over it; of the legs only the longer one. NOT PRINTED YET.
