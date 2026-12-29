## Changelog

### 2026-12-28 - The 3D Editor and the 3D Splitter are one tab with tiles (W-82, first part)

- The tab is called 3D Imagine for now. The name is in one line of the code.
- On the left are the tiles Prepare, Edit, Split, Paint and Join, and under them Print. One is open; its tools are beside it.
- The model, where it stands, the side it is seen from, the chosen part and the hidden parts stay when the tile changes.
- One button opens every file. A 3D model starts at Prepare. A new design starts at Edit.
- One start page, and one row of open designs in which a model is there once.
- The parts of a split are on the right, each with its name over its size.
- A part that is only hidden comes along when the changed shape is taken over from Edit; the question says so, and says that the cuts and connectors are gone from the changed shape. In Edit it stays hidden.
- The one entry of an open model shows what was done last: in Edit its design, in the other tiles the model, with the question when both were changed. Closing it closes both; each stays in its list.
- "Split it for me" is there once, with its settings and plan under it. Join says what to do while the model is in one piece. A saved project dropped together with a shape file opens too.
- What was stored before opens as it was: designs, splits, the last tab, and Print opened from the 3D Splitter.


## Test results

### 2026-12-28 - One tab with tiles (W-82, first part)

- Type check and lint: clean.
- Unit tests of `split`, `print`, `lessons`, `state` and `ui`: 1556 of 1559 passed in one run on a busy computer. The three others, two limits of time in `sharedModel.test.ts` and one in `keptResults.test.ts`, passed when they ran again with less beside them.
- Browser tests of the files that were changed, Chrome: passed, some after a fix in the app or in the test. New: `one-editor.spec.ts` (9). Not run here: `quick-reopen.perf` and `split-memory`, which skip themselves without their setting, and the whole suite.
- Close to its limit of time: "a plan takes the gaps of the test for all its connectors" (`fit-test.spec.ts`, limit 200 s) ran out of time three times on a busy computer. Later, with less beside it, it passed in 3.3 minutes, and in 3.2 on main without this change.
- Faults the tests found, now fixed: the tab did not lead back from the Sketch page; a click in the middle of a part's row hit "One color"; the word about the quick preview lay under the view cube at 768 px; a hint named a button that is in another tile.
- After a review: hidden parts through the changed shape, exact shapes too (unit test, and in the browser), and the one entry of a model in Edit and in the other tiles (browser). The two browser tests ran on GitHub only.
