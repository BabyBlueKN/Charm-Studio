## Changelog

### 2026-12-23 - A large split opens again in seconds (W-12)

- **A split figure that was worked out once opens again quickly:** what each step made is kept in the browser and taken from there. A figure of 390,000 triangles in 12 parts took minutes and now takes about ten seconds.
- **Undo, Redo and a connector set back to what it was are quick too:** pegs, supports and what holds the parts come from memory, and need no waiting after the parts are there.
- **It is only a shortcut.** When it is missing, damaged, half written or from another version of the app, everything is worked out as before, with the same result. So the first opening after an update of the app takes as long as it did.
- **It never takes room from your own designs.** It holds 1.5 GB at most, the longest unused goes first, it stops while the browser has less than 2 GB left for the app, and it goes when a design or a model needs the room. Deleting a model deletes what belongs to it. It stays in this browser.
- A saved design is as before: same file, same format, and it opens on other computers and in older versions.

## Test results

### 2026-12-23 - A large split opens again in seconds (W-12)

- UNFINISHED: a second own figure, the memory of the tab after `restEngine.ts`, the room really used in the browser, and the long suites are still to be done.
- Times in Chrome on the busy PC (load 74 to 100 %, other programs used it too), until all is worked out, before and after:
  - Made-up figure, about 400,000 triangles, 12 parts: opened again 121.6 s and 9.4 s; Undo 25.5 and 1.8; Redo 33.4 and 2.0; four times Undo 11.4 and 2.2; four times Redo 46.7 and 3.9; a connector set back to what it was 45.1 and 0.9.
  - A real figure (not in the repository), 393,778 triangles, 12 parts: opened again 324.2 s and 12.6 s; Undo 73.0 and 1.5; Redo 64.1 and 1.9; four times Undo 34.0 and 58.6 (that state had not been worked out before); four times Redo 53.0 and 2.6; the connector 49.3 and 1.3.
  - Not faster: anything that is asked for the first time, such as another size of the connector (45 to 80 s on the real figure).
- The same parts: sums of every part, step, colour list, name, connector, way up, support and STL (33 and 35 sums) are equal between the version before and this one, worked out anew and from what is kept, on both figures. All 20 files in the saved 3MF are equal before and after opening again.
- PASS - `keptResults.test.ts` (19: each of 14 kinds of step, a whole split, damaged, of another version, half gone), the store with the model library (49), the version of the code (3), `quick-reopen.spec.ts` in Chrome (1), type check and lint of the changed files.
- The tab holds 2,040 MiB with the real figure, 2,067 before: 1,047 of it is the memory of the cutting library. `restEngine.ts` lets that go; NOT MEASURED yet in the browser.
