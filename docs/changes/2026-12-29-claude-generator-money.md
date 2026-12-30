## Changelog

### 2026-12-29 - 3D model from pictures: one yes is one computer

- Each request for a graphics computer has a number that counts once. The number is used up, and the record of the rental written, under a lock and before anything is asked of RunPod. The same command run twice at once, or again later, is refused; another computer needs a new request and a new yes.
- A yes holds only for the run and the amount it was given for, and only while that run still asks: not after a stop, and not when a newer request took its place.
- A computer that is connected after "Stop" is removed at once, and its cost is on the receipt. Before, the page only warned of it.
- When RunPod refuses to remove the computer, it tries ten times and then ends itself, also after "Remove the computer" and at the limit. Before, it tried without end until its last stop time.
- A model that was already stored when the page closed is opened, and no computer is asked for a second time.
- A window of the app first reads what another window has done with a run. A finished model and its receipt are no longer written over by an older copy.
- Runs that were stored before open as they are.

## Test results

### 2026-12-29 - One yes is one computer

- `tools/image-to-3d.test.ts`: five programs at once with the same yes leave one record, three times over; the same command after the rental was ended is refused; another run, a larger amount, a withdrawn or replaced request are refused; a lock that was left behind stops the rental and says what to look at.
- `run`, `store` and `server` tests in `apps/web/src/generate`: a computer that comes after the stop, one that RunPod refuses to remove at first, the page closed right after the model was stored, two windows with the same run. `workers/image-to-3d/test_server.py`: the end after ten refusals, when asked to go and at the limit.
- The new tests for each of the six faults fail with the code before. All of it runs against a pretended service: nothing was rented and nothing was spent. No real run has been made yet.
