## Changelog

### 2026-12-29 - 3D model from pictures: the pictures are checked first

- Before a graphics computer is asked for, ChatGPT can look at the pictures: does each show the side it was given as, the whole figure, and only one? If not, the run stops there, before a computer is asked for. Other pictures can be given, or the run goes on with these.
- It names the parts of the figure and their colors, and says at the end which of them it finds on the finished model.
- If nobody can look, for example because the allowance is used up, the run goes on without it and says so. The check can be switched off. Runs that were stored before stay as they are.
- A rented computer that is on is always shown as on, above the page, with its cost so far and "Remove the computer": also one that was started before the button was pressed, connected after a stop, or left on when the page was closed. The app looks for it from the first step on, and while no run goes on, without that counting as use of the computer. When it cannot ask, it says so.
- The computer is told the limit as soon as it answers, not only when it is needed. A stop during any step before the model removes it, and its cost is on the receipt.
- A run that goes on asks for only what is left of its amount, never the whole of it again. The request names the price per hour, the most hours and the amount, and has the price read again right before the start. When nobody knows what an earlier computer cost, a new amount is asked for.
- A computer that could not be removed, or could not be asked, is asked to go again and again until that is confirmed, also after the app was opened anew. The page says so in red.
- The box of a computer that is on stays while a model from a file is made. A cost that is not known says "not known", never $0.00.
- Each rental has a record of its own on this PC before the computer is created (`tools/image-to-3d.mjs rent`, `connect`, `rentals`, `forget`), so a lost answer is found again and removing one computer never touches another. No key and no address is printed.
- The computer's own limit only moves earlier, unless a new amount was named. An open page no longer keeps an idle computer on. A computer that only stopped costs nothing: it is rented without a volume.
- A computer that is gone since nobody knows when, also one that never answered, counts on the receipt with the most it can have cost, and only the rest of the amount is asked for again.
- Also a computer that was created but never connected, and one that ran while the app was closed, is counted when it is forgotten. "It never started" is a button of its own, for one that surely never ran.
- Only the model that a computer was rented for uses and removes it. A phone and a PC no longer take each other's computer; the page says when one is on for another model.
- The computer removes itself after 20 minutes without work counted from when it is ready, not while it is still loading. Loading has a limit of its own that leaves time for a model within the amount.
- When RunPod names a higher price at the start, the tool prints the earlier stop that the computer has to get.
- After a stop because of the pictures the main button is "Go on with these pictures"; the warning stays under "Not sure about". A part that a wish took away is "Left out, as you wished". A model is finished also when nobody could look at it at the end.

## Test results

### 2026-12-29 - Check of the pictures before a run

- New unit tests in `apps/web/src/generate` (`parts`, `run`, `server`): good and bad pictures, a left side that may be the right one, answers in a wrong form, nothing rented before the check, going on all the same, no allowance, a silent server, parts looked for with and without wishes. All tests of the folder passed.
- Every way a run can end with a computer on: stopped while the pictures are checked and while it waits, connected at that moment or later, started before the button, pictures that are no good, limit reached, no price, removal refused, page closed and opened again, no answer, a second run after the first (`run.test.ts`, `store.test.ts`, `server.test.ts`, and in the browser).
- The review of the money: a computer connected while another is removed, a resumed run with 0.30 of 0.50 dollars spent, a stop while nobody answers, a run from a file beside a computer that is on, a second window with a larger allowance, output without key and address, a lost answer to the creation (`run`, `store`, `server`, `tools/image-to-3d.test.ts`, `workers/image-to-3d/test_server.py`). Each of these fails with the code before.
- The second review of the money: a computer that never answered, one that fell silent and ran on to its limit, a phone beside a PC, a run that is refused while a computer still has to go, a record that cannot be read while a run waits, a higher price at the start, weights that load slowly or never (the same files).
- The browser test `generate` now begins with a picture of the wrong side. ChatGPT is played in all tests: no real picture has been checked this way, and no real model has been made with the page.
