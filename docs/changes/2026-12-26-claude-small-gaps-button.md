## Changelog

### 2026-12-26 - Free what touches, in Prepare of the 3D Splitter

- A new button **Free what touches**, before cutting: an arm, a braid, a flower or something held that lies against the figure gets a small gap (0.4 mm at first, 0.2 to 0.8). Click things on the model, or **Find them for me** lists them with ticks. **Joined where?** asks for the place that stays joined when it is not known.
- The result is looked at first, **Before** and **After**. **Keep it** makes it one step to undo, **Put it back** changes nothing. Cancel ends the work at once. What cannot be freed says why beside its name, and the others go on.
- Where a thing came free, the skin takes the clean colour beside it, so nothing of the other colour stays behind.
- Kept, it is part of the prepared model: Split it for me works on it, and a saved model opens with it. Sizes are NOT TESTED in print.

## Test results

### 2026-12-26 - Free what touches, in the app

- Unit tests of the tool, the saved steps and the kept results: 81 of 81. All unit tests of the app and the defaults: 1,253 passed, 4 skipped, 1 ran out of time (a cut of a shell, 64 s against its limit of 60 s on a busy computer; it passes with more time and does not use this tool). Type check, lint and build clean. After the engine's second review came in: this tool 12 of 12, type check and lint clean; the engine 43 of 43 with a limit of 120 s for each test, while 13 or 14 of them run past the usual 5 s on a busy computer. All unit tests, the build and the browser test were not repeated here after that. With the finished engine, 2026-12-27: this tool 12 of 12 and the engine 95 of 95; one example of this tool had to be made narrower, as the stricter engine rightly refuses the thin lip it left.
- Browser test: 3 of 3, light and dark: choose, say where it stays joined, stop, free, compare, put back, keep, undo, redo, save and open again with exactly the same shape and colours; Escape by keyboard; accessibility check; 768, 1024 and 1440 px wide.
- Two real painted figures in the app: arms and a held thing on one (47 to 79 s), the arms on the other (43 to 71 s). Close-ups looked at: the gap shows, the shapes stay, no cracks. The streaks of the other colour on the skirt are gone; on one figure a faint ring and slightly darker patches remain. The first review fixes of the engine had brought flecks of the other colour back; that is fixed, with a test that fails without it (3,131 triangles in the wrong colour). Repeated on 2026-12-27 with the finished engine, which had refused the held thing for a while: arms and held thing free in 60 s, the arms of the other in 25 s. No flecks, cracks or spikes in the views looked at. On the second figure a small step on the inner edge of one arm at the waist and ragged darker patches behind the hands remain.
- Split it for me on one freed figure: 12 parts, among them the arms and the held thing. The cut took 41 minutes on a busy computer; not compared with the same figure without gaps.
- Still refused: the long hair of one figure (no room for an even gap). Of 21 places tried as the joint of plain bars, 2 are refused although the ones beside them work; that lies in the engine. Nothing was printed.
