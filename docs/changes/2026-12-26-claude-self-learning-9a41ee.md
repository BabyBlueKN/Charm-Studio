## Changelog

### 2026-12-26 · Learning from prints, sliced files and cuts (W-72 b, c, e, f, g)

- After Printed the app asks how it came out, with a photo if wanted. Settings, What I learned, shows every single result with where it is from, each with Remove, and reads a file of results.
- What was learned is the same on the phone and the computer where the shared folder is on (`what-i-learned.json`). What is removed on one is gone on both, also on a device that was away for long; what the other one learned meanwhile stays.
- Lines from pictures: what the last pictures say is now offered under the sliders, with Use and Always, and changes nothing by itself. Settings has "Ask first" to end Always.
- Undo after Printed takes back only the answer given there, and an earlier one is back. A photo stays with the one answer it was added to.
- Learners for the first layer against the height, minutes and grams, which parts of a figure belong together, and filaments for colours. Each is used only while it is better than the fixed rule on models it has not seen, and never makes a print less careful than the fixed limit. The Print tab, the estimates and the Splitter do not call them yet (`apps/web/src/state/learnedUse.ts`).

## Test results

### 2026-12-26 · Learning from prints, sliced files and cuts (branch `claude/self-learning-9a41ee`)

- Unit tests: 89 files, 786 tests passed (`apps/web/src/state`, `ui`, `print`, `printing`, `tools`); 12 files, 168 tests passed (`packages/learning`, the learning state, shared lists, Inventory). Typecheck and build passed, ESLint is clean on the changed files. The other packages were not run.
- Browser (Chrome): `learned-prints`, `learning` and `inventory-counter` passed, 16 tests, the question and the page in light and dark at 1440, 1024 and 768 px with axe. On the server with the built app `shared-lists` passed, 8 tests: phone and computer share what was learned, and what is removed goes on both. The other browser tests were not run.
- Six figures, 99 plates sliced earlier, each figure guessed from the others: grams on the X2D 19, 23 and 38 % off by the rule for one, two and more colours, 17, 14 and 19 % with learning. Minutes: no gain, the rule stays. Arms and head apart: 3 of 3 figures against 1 of 3. Nothing here was measured on a real print, and no fit was tested.
- After an independent review (10 faults, each with a test that failed before): 2,000 random orders of changes on three devices with wrong clocks, lost answers and failed storing, and 6 against the real folder code: nothing lost, doubled or brought back. The real results give the same factors and habits as before. `three devices, everything in a random order` of the filaments (not changed here) ran over its limit of 2 minutes on a fully loaded computer; with more time it passed, on the version before too (377 s against 325 s, side by side).
- After the second review (learned lines only offered, Undo and photos tied to one exact answer, a record that can always be read again): 165 unit tests passed (`packages/learning`, lines of pictures, answers, photos, `tools/designFolder`) and the 3 of `tools/sharedLists` about what was learned, with 2,300 random orders that now also undo, read back everything that is written, and use a folder that knows nearly as many devices as it can. `learning` in the browser passed, 7 tests, light and dark at 1440, 1024 and 768 px with axe. Typecheck passed and ESLint is clean on the changed files.
