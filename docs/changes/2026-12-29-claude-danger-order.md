## Changelog

### 2026-12-29 Print names the worst two parts first (W-72 g)

- Of the parts that may fall over or come off the plate, Print names at most two; the others are folded under "Also slim", each with what to do or a button that shows it. The button that adds brims and feet is still for all of them.
- First come parts like one that moved or came loose in an earlier print, then the tallest for the little it stands on, then the one with the thinnest piece that starts in the air and grows by itself. The "?" says that this order is a guess until more prints are answered.
- What cannot stand is decided as before; only the order is new. Save stops for the same parts.
- With each saved figure the app keeps what was measured of each part: places that start in the air, the thinnest such piece, how much is not over its foot, and how often the nozzle comes back from other parts while it stands. After an answer these stay beside how the part came out, without names. Nothing is worked out from them yet.
- The gap that earlier prints ask for says "gap" in its button, as it stands below another size.
- With our own support chosen and none from the slicer, a part without ours no longer counts as supported by the slicer when Print looks for earlier prints like it.

## Test results

### 2026-12-29 The order of danger

- `packages/bambu3mf/test/danger.test.ts` (7, made-up shapes): a hanging leg, one that stands on the plate, an arm that grows out of a part, shared layers, and the order. New cases in `beforeHints`, `afterPrint` and `printFacts`. TypeScript, and ESLint on the changed files, passed. `print-files` has a new browser case with four parts on tips.
- Measured in the sliced files of four real plates: the measures do not separate the two parts that failed from the four that came out on the same plate. The order names one that failed and one that did not. No print has shown that the order is right.
- The new row was looked at on made-up parts, light and dark, 1280 and 390 px wide.
- It takes 0.2 s for a part on average and 1.2 s at most, once for each shape: while laying out only for parts that are warned of, and for all of them when a figure is saved.
