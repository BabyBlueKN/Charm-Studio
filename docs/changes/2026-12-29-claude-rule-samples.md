## Changelog

### 2026-12-29 - Test the limits of the check on your printer

- **Check before saving, Show all, Test the limits on your printer.** Ten small numbered samples on one plate, under an hour by the estimate here: parts that stand on 0.8, 1.5 and 3 mm², one of them with a joined foot, legs that begin in the air, and a thin neck and a slim post, each as usual and with care.
- For each sample there is a short list to say how it came out. When a tip fell, the check gets stricter for that printer and filament, never looser. When "With care" came out better, Print says so beside it. What I learned lists the answers, and they can be forgotten there.

## Test results

### 2026-12-29 - Test the limits of the check on your printer

- `rulePiece.test.ts`: ten closed samples of one piece each, on the plate, tips as large as they say. `rules.test.ts` and `ruleTest.test.ts`: what is kept, a limit that only gets stricter, when care counts as better, the words. `one-check.spec.ts`: the file with its samples, an answer and what it changes. The app's own check names each sample as it should: 1 and 2 under the limit, 3 over it; of the legs only the longer one. NOT PRINTED YET.
