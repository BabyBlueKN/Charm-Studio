## Test results

### 2026-12-29 - Variable layers, variable filling and print order, sliced (#363)

- Bambu Studio's command line, A1, 0.4 mm. `tools/bambu/how-parts-check.ts` has two new parts, `together` and `pairs`, that read the G-code: order, layers against the list in the file, walls and filling of each part, time and weight against the estimate. All as chosen; the numbers are in `docs/design/PRINT_WORKSPACE.md`.
- Two parts that print together with different layers take longer in Bambu Studio too: 32 min with one at the fastest end, 26 min with both in the middle. This bears out the expectation that changed in `shapeLayers.test.ts`.
- A real figure of 9 parts in 6 colors: sliced without an error or warning in all three ways. The estimate is 17 % low with even layers, 22 % with variable ones and 24 % with variable filling too. Part of it is support of the slicer that gets layers of its own.
- Nothing was printed.
