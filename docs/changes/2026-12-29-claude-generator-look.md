## Changelog

### 2026-12-29 - 3D model from pictures: the pictures are checked first

- Before a graphics computer is asked for, ChatGPT can look at the pictures: does each show the side it was given as, the whole figure, and only one? If not, the run stops there, before a computer is asked for. Other pictures can be given, or the run goes on with these.
- It names the parts of the figure and their colors, and says at the end which of them it finds on the finished model.
- If nobody can look, for example because the allowance is used up, the run goes on without it and says so. The check can be switched off. Runs that were stored before stay as they are.
- A rented computer that is on is always shown as on, above the page, with its cost so far and "Remove the computer": also one that was started before the button was pressed, connected after a stop, or left on when the page was closed. The app looks for it from the first step on, and while no run goes on, without that counting as use of the computer. When it cannot ask, it says so.
- The computer is told the limit as soon as it answers, not only when it is needed. A stop during any step before the model removes it, and its cost is on the receipt.
- After a stop because of the pictures the main button is "Go on with these pictures"; the warning stays under "Not sure about". A part that a wish took away is "Left out, as you wished". A model is finished also when nobody could look at it at the end.

## Test results

### 2026-12-29 - Check of the pictures before a run

- New unit tests in `apps/web/src/generate` (`parts`, `run`, `server`): good and bad pictures, a left side that may be the right one, answers in a wrong form, nothing rented before the check, going on all the same, no allowance, a silent server, parts looked for with and without wishes. All 74 tests of the folder passed.
- Every way a run can end with a computer on: stopped while the pictures are checked and while it waits, connected at that moment or later, started before the button, pictures that are no good, limit reached, no price, removal refused, page closed and opened again, no answer, a second run after the first (`run.test.ts`, `store.test.ts`, `server.test.ts`, and in the browser).
- The browser test `generate` now begins with a picture of the wrong side. ChatGPT is played in all tests: no real picture has been checked this way, and no real model has been made with the page.
