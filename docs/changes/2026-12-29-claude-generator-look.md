## Changelog

### 2026-12-29 - 3D model from pictures: the pictures are checked first

- Before a graphics computer is asked for, ChatGPT can look at the pictures: does each show the side it was given as, the whole figure, and only one? If not, the run stops there and has cost nothing. Other pictures can be given, or the run goes on with these.
- It names the parts of the figure and their colors, and says at the end which of them it finds on the finished model.
- If nobody can look, for example because the allowance is used up, the run goes on without it and says so. The check can be switched off. Runs that were stored before stay as they are.

## Test results

### 2026-12-29 - Check of the pictures before a run

- New unit tests in `apps/web/src/generate` (`parts`, `run`, `server`): good and bad pictures, a left side that may be the right one, answers in a wrong form, nothing rented before the check, going on all the same, no allowance, a silent server, parts looked for with and without wishes. All 55 tests of the folder passed.
- The browser test `generate` now begins with a picture of the wrong side. ChatGPT is played in all tests: no real picture has been checked this way, and no real model has been made with the page.
