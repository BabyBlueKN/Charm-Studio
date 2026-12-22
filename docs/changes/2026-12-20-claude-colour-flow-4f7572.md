## Changelog

### 2026-12-20 - Split by colour: review the parts before anything is cut

- **Each colour part can stay on the body.** In the list of parts a split by colour would make, "Leave on the body" keeps a colour with the body: it stays attached to it. Thin shading and dark patches no longer come off as strips that cannot be printed. Part 1, the largest colour, is always the body.
- **Colour parts can be joined as one part**, such as the eyes and the mouth: tick two or more and choose "Join as one part". "Split apart" makes them parts of their own again. Nothing is cut before "Make parts".
- **Small things of several colours, such as the eyes, come off together as one part, each whole**, instead of staying on the body. They are listed as a part of their own, shown in the colour that covers the most of them.
- When every colour is left on the body, "Make parts" is off: there is nothing to cut.

- **Review 1 fixes (Codex review of CX-35d):**
  - **A colour only on repaired places is checked again before it is left out.** Every colour that is shown, and the small things of several colours, are in the check of what a choice reads back as; only after it is a colour with nothing to cut left out. Before, such a colour was dropped ahead of the check, so a large repaired area was silently cut with the body, and a model repaired all over could give a part with an empty choice.
  - **Split by colour never lists more parts than the part limit allows,** the part of small things of several colours counted.
  - **A colour that could not be cut out keeps its name after colours were joined or left on the body.** The colours go along with what is cut; a joined part is named by all its colours ("The joined part (red and black)"), the eyes as "The part of small things of several colours".
  - **The button to leave a part on the body says one thing.** It reads "Leave Part 2, red, on the body" or "Cut off Part 2, red, after all", with no pressed state that said the opposite. Parts are named with their colour in words for screen readers. After "Join as one part" and "Split apart" the keyboard goes on at the part that was made.
  - Splitting a ticked joined part apart clears its tick. A part number that is the body or not in the list cannot be left on the body. The hint says a part left on the body stays attached to it, as "Painted like the model" can still print its colour.

- **Review 2 fixes:**
  - **The eyes stay whole when the part limit trims the colours.** With the part of small things of several colours over the limit, that part stays as it was found and a place is kept for it; the colour that covers the least goes with the colour most like it until all fit. Before (review 1), fewer colours were told apart from the start, which could send a pupil to the body and the white of the eye to another colour.
  - **After "Split apart" of a joined part that was left on the body, the keyboard goes on at the first colour's "Cut off" button,** not at a tick that is off.

- **Review 3 follow-ups:**
  - **The body stays the largest colour when colours go together to fit the part limit.** A colour that would cover more than the body with what it takes in is passed over for the next most like it; at the last the body takes the colour itself.
  - **A colour that goes with another to fit the part limit is said in words,** under the list: "To stay within the part limit, the white goes with the yellow part. Raise the part limit to keep it apart." (or "stays on the body").

## Test results

### 2026-12-20 - colour review, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split packages/render`: 29 files, 265 tests (on top of CX-35c, claude/splitter-fixes-4f7572).
- PASS - Chrome `model-split clean-split`: 36 passed, including "a split by colour is reviewed before it is made: a colour left on the body, two colours joined as one part".
- PASS - `npx tsc -p tsconfig.json --noEmit`.
- NOT RUN - the owner's turtle with the review step: waits for smooth seams and flat seats (separate branches).

### 2026-12-21 - colour review, review 1 fixes, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split packages/render`: 29 files, 269 tests. New: a repaired-only colour that is not the largest is refused; an eye on a model repaired all over is refused; never more parts than asked for with the eyes counted (these three fail on the code before: checked); a skipped colour named after joins and leaves (the helper it uses is new).
- PASS - Chrome `model-split clean-split`, port 5181: 36 passed, 9.7 min. The review test now also checks the leave button's name with its colour and that it has no pressed state, the focus after Join and Split apart, and that a tick does not stay after Split apart (it fails on the review list before: checked).
- PASS - `npx tsc -p tsconfig.json --noEmit`; `npx eslint --max-warnings 0` on the changed files; `node tools/fold-changes.mjs --check`.
- NOT TESTED - the joined part's volume and reopening a saved joined split in the browser test; a screen reader; the accessibility scan (`a11y`); full suite and build.
- NOT RUN - the owner's turtle with the review step.

### 2026-12-21 - colour review, review 2 fixes, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split packages/render`: 30 files, 270 of 271 passed with other heavy tests running; the one failure was the timing test "takes a model of 400 000 triangles in a few seconds" (4.8 s against 3 s, `rough.test.ts`, not changed here), which passes alone (10 of 10 in its file).
- PASS - the limit test now requires the eye, pupil and white, to stay one whole part at limits 4 and 3, also on a cut part where the read-back is checked (fails on the code of review 1: checked). At a limit of 2 only two colours are told apart from the start, so no eye is found: 2 parts.
- PASS - new `apps/web/src/split/model.test.ts`, 2 tests: "Make parts" through to the message with a worker that cannot cut one of the parts, after a join and after a leave; it fails when the colours are not passed on to the step (checked).
- PASS - Chrome `model-split clean-split`, port 5181: 36 passed, 9.1 min. The review test now also joins, leaves on the body and splits apart, and expects the first "Cut off" button to have the focus (fails on the review list of review 1: checked).
- PASS - `npx tsc -p tsconfig.json --noEmit`; `npx eslint --max-warnings 0` on the changed files; `node tools/fold-changes.mjs --check`.
- NOT TESTED - a colour that cannot be cut out with the real cutting worker in the browser (the test uses a stand-in worker); a six-colour model at the default limit of 6 (same code path as the limit of 3 that is tested); the joined part's volume and reopening a saved joined split in the browser test; a screen reader; `a11y`; full suite and build.

### 2026-12-21 - colour review, review 3 follow-ups, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split packages/render`: 30 files, 273 tests. New: the body stays the largest when a colour is merged at the limit, on the reviewer's banded ball (fails without the guard: checked); the words for colours merged at the limit.
- PASS - Chrome `model-split clean-split`, port 5181: 36 passed, 9.4 min.
- PASS - `npx tsc -p tsconfig.json --noEmit`; `npx eslint --max-warnings 0` on the changed files; `node tools/fold-changes.mjs --check`.
- NOT TESTED - the words about the part limit as shown in the browser (only the words themselves and the notes they are made from); the rest as listed under review 2.
