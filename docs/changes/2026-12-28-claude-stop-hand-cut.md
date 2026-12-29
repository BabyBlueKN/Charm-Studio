## Changelog

### Stop a cut made by hand in the 3D Splitter

A cut along a whole edge now says that it can take ten minutes or more (it said one to three: a head of hair took 11.6 minutes in the browser on a busy computer). Press Stop beside the working note or, once it has run for a second, press Escape to keep the model, marks and undo history as they were. The note shows the current step and elapsed time. You can adjust the marks and cut again.

A cut made this way is kept in the browser like any other, so a design opens again without making it once more. If the cutter runs out of memory, the page says so, the model stays open and no other way is tried. Divide cannot be stopped yet.

## Test results

### Stopping a hand cut and trying again

* Ran the cut tool, model and dots tests with one worker. All 80 passed. The new tests interrupt a straight cut with Redo available and a whole edge cut during a retry. They check marks, history, retry suppression and the parts from a fresh cut.
* A disposable worker loads the selected mesh, original skin, colour data and any brushed ancestors. Stop terminates that worker and its Manifold engine. The original worker keeps the model and accepts new meshes only after the cut succeeds. Each cut pays for a fresh engine and a copy of the inputs. Peak memory can be higher while both workers are live.
* Local timing in Node with a bundled worker and a generated sphere of 32,768 triangles. A plane cut took 1.110 s. An instrumented repeat requested Stop 10 ms after the signal at entry to the cutter. The worker exited 0.037 s after Stop. The next cut took 1.245 s including worker startup and exit. The returned mesh arrays matched the first cut exactly. The harness supplied a cloned input and collected the results in memory. These timings cover this fixture only.
* The browser test covers Stop, Escape, editing the connector and cutting again. Playwright timed out waiting for the local server. Local connections returned EACCES. Browser timing and interaction still need confirmation in CI.
* Stop while a cut made before is looked up: the parts behind Redo stay as they were. `apps/web/src/split/keptResults.test.ts`.
