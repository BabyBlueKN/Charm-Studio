## Changelog

### 2026-12-29 The app opens sooner without a graphics card, and the splitter's browser tests take about half the time

- The soft room light of the 3D view is now worked out when the first thing is drawn that it falls on, not when the page opens. An empty plate looks the same without it. On a computer without a graphics card, such as the test machines, a page opens in about 2.5 seconds; it took about 6. What is drawn stays the same.
- In `model-split.spec.ts`, 15 tests ran twice, in light at 1440 px and in dark at 1024 px. Each now does its work once, and every screen it checked is checked in both looks (`looks`): 40 tests in place of 55, with the same number of checks in each.
- Ten of its tests use a smaller figure of the same shape, because the cut works in millimetres. Every expected size went down with it. Where size itself is what a test looks at, the figure stays as it was.
- Finding a colour in a picture of the view no longer takes over three seconds each time.
- One check was too weak before: a second, wider loop drawn around a place only had to change the text, and "Finding the place" did that already. It now waits for the new place.
- No limit was loosened, no test skipped and no retry added. How tests are shared between machines is as it was.

## Test results

### 2026-12-29 Quicker browser tests

- On GitHub's machines the splitter tests took 1507 s before (55 tests, full run of main at `f3da0dfe`) and 810 s after (40 tests, short run of `4029b3cb`): 46% less. The aim was half. On one cloud machine, each time beside another run: 2513 s before, 1522 s after, 39% less. Two of the tests before had reached their time limit there.
- Eight other long files, on the same machine, before and after: 3155 s and 2957 s, 6% less, from the room light alone. Two of them were a little slower that time.
- All 40 splitter tests passed in one run on the development server. After joining the newest main (`4a203cc5`) they passed again, all 40, on the development server and on the finished build, there with the start-up check. The times above, the breaks below and the unit tests are from before that joining, except that `photo-colour` and `render` passed again after it.
- Breaking the app on purpose, 29 ways, one at a time, at least once for each changed test: 27 were noticed by the test meant to. The size of a drawn place was not, which led to the stronger check above; with it, it is noticed. The room light left out altogether is not noticed by the splitter tests, but by two of `photo-colour.spec.ts`, which pass with this change.
- The same screen before and after, light and dark (`docs/changes/quicker-tests/same-view.jpg`): equal to the pixel, but for the start time written in the status bar. Equal too: an empty plate, the six small pictures, both working looks, and after the graphics card was lost and came back.
- Colours and look: `render`, `dark-view`, `visual`, `many-colours` and `photo-colour` passed, dark-view and visual after a fresh start of the test server.
- All 714 unit tests that depend on the changed file of the 3D view passed (53 files, Node 24). The whole unit suite did not finish: it was stopped at a limit of 90 minutes. Until then two files had failures, neither from this change: three tests of `storage.test.ts` need a newer Node than this machine's 22 (the same on main; all 31 pass on Node 24), and one test of `cutter.test.ts` went over its limit of 120 s beside other work (alone 106 s, on main 107 s). TypeScript passed; ESLint without errors; the build works.
- Three tests fail on this cloud machine with and without this change, and passed on GitHub before it: `generate.spec.ts` "makes a model from pictures", `order-pictures.spec.ts` "whose price it is" and `split-walk.spec.ts` "goes over the parts" (a page 13 px too wide).
- Not run here: the full run on GitHub, the rest of the unit suite, the other browser tests, a computer with a graphics card. Nothing to slice or print: no shape and no file changes.
