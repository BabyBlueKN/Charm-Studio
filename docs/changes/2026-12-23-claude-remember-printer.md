## Changelog

### 2026-12-23 - Small things from the rehearsal of the first cookie set

- **A new design keeps the printer, nozzle and plate chosen last**, on this device. Before, every design started with a 0.2 mm nozzle, which makes a set take about 4 times as long. Until something is chosen a design starts as before (A1, 0.2 mm, Textured PEI Plate). Undo changes only the open design, and opened designs and files keep their own printer. The choice is kept in the browser, not in the design, so the file format is the same. A new cookie on the phone uses it too; the phone still has no printer choice.
- **A cookie made while only handles are open gets a design of its own**, so the set is not printed together with the handles. This holds for shapes, pictures, words, lists of names and My shapes, and for a design of only locks. A message says that the handles are still in their own tab.
- **The steps bar fits a design of only handles**: Handles, Check, Save for printing. It said "Choose a cookie, Start here".
- **The steps bar no longer goes back to "Picture" after opening designs together.** With several sets and none chosen, the steps and the check are about all of them.

## Test results

### 2026-12-23 - Printer chosen last, handles apart, steps bar, and the import time (Windows, Chrome)

- New: `apps/web/e2e/first-set.spec.ts` (5 tests, one of them at phone size), `apps/web/src/state/lastPrinter.test.ts`, and cases in `flow.test.ts`. The case for two sets with none chosen now expects finished steps; it expected steps still to do.
- Unit tests of the web app and the document package: 929 pass, 4 skipped as they are set up. Browser tests of the flow, handles, start, save, tabs, phone, printing, lessons and menus: 132 pass. Typecheck and lint of the changed files pass.
- Import of `jumpsuit.jpg`, three runs each of `artwork.perf.spec.ts` with the development server on a PC with 12 logical processors:

| Other load on the processor | Cookie ready to add | Set visible in 3D |
|---|---|---|
| About 20 to 40 % | 8.5 to 10.3 s | 11.0 to 13.2 s |
| About 55 to 80 % | 14.8 to 16.2 s | 18.7 to 20.2 s |

- The target of 15 s is met at the lower load and missed at the higher one. A fully quiet PC was not measured, and nothing was made faster.
- Not tested: a real phone, other browsers than Chrome, the whole unit and browser suites, and printing.
