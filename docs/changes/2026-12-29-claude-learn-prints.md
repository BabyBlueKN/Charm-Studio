## Changelog

### 2026-12-29 Learning from how prints came out (W-72 b, c, g)

- The question after a print has one more answer, "Support hard to remove", and "Came off the plate" is now "Moved or came loose", which asks what happened: off the plate, loose from its support, or shifted near the top. One press is still all that is needed. After it one can say which part it was, what the print really took in time and weight, and add a photo. Undo takes all of it back.
- With the answer the app keeps the printer, nozzle, filament, layer height, brim, support, connector and way of lying, as far as the file told it. Names of parts and figures stay in the browser for the question and never go into what was learned.
- Connectors: when two prints or more on the same printer, nozzle and filament came out too tight or too loose, and at least two thirds of those that speak about it agree, another gap is offered beside the usual one, one step of 0.05 mm at a time. One press takes it, one goes back. Prints that contradict each other offer nothing.
- Time and weight on Print: with three models or more whose real figures are known, and only while that comes nearer to them than the plain estimate, Print says by how much this printer is off. "Count that in" corrects the figures shown for that printer, and follows each new print. Files and the figures of the slicer stay as they are.
- Print says when a part is like one that came off the plate before, with one button for the brim or foot that held since, and when support like this was hard to take off before, with the kind that came off well.
- A part like one that moved higher up while it printed gets "Lay it lower", with one button where a lower way is known, for all of them in one step of Undo. The warning that a part may come off the plate stays, with its brim or foot. A part that cannot stand is named by that warning only, which then also says what became of a part like it, and offers to lay it lower where no way up stands better.
- One print can have several answers: after a part is chosen, "And the rest?" takes "Came out well" or "Something else happened". Parts that stood still beside one that moved are not warned of for it.
- PLA Tough and PLA Tough+, and PLA Silk and PLA Silk+, are told apart in what was learned. Answers kept before this about one with a plus count for the one without.
- Nothing of this changes a shape, a file or the standard for cookie cutters, stamps, handles and locks.
- The list of facts of saved files in the browser has a version now. The old list is read as it is; one of a newer app is left alone.

## Test results

### 2026-12-29 Learning from how prints came out

- Unit tests with made-up prints, one worker: the learners (gaps, parts that came off, support), the answer by part, real minutes and grams, the old list of facts, and the facts of a figure, with contradicting and very few answers. All passed, with the older tests of learning and of prints that wait. TypeScript, and ESLint on the changed files, passed.
- The new browser test `after-print` goes through the question, the lines on Print and the gap beside a connector, light and dark, on a computer and 390 px wide. `learned-prints` and `print-where` have new cases and are left to GitHub.
- No real print was answered with it yet, so no gap, factor or hint is proven by a real print. No slicing, no printing.
