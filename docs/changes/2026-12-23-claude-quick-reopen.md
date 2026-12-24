## Changelog

### 2026-12-23 - A large split opens again in seconds (W-12)

- **A split figure that was worked out once opens again quickly:** what each step made is kept in the browser and taken from there. Two figures of 12 parts took two to four minutes; now they take five to eight seconds.
- **Undo, Redo and a connector set back to what it was are quick too,** about one second instead of half a minute, also right after opening.
- **A split takes less memory:** the cutting library is let go when it has grown large. With a large figure the tab holds about 1 GB instead of 2.
- **Best looking, Simple and Strong are kept too,** with the supports for parts that lean.
- **It is only a shortcut.** When it is missing, damaged, half written or from another version of the app, everything is worked out as before, with the same result. So the first opening after an update of the app that changes how a split is made takes as long as it did.
- **It never takes room from your own designs.** It holds 1.5 GB at most, the longest unused goes first, and all of it goes when a design, a model, a shape, a font or a printer needs the room. Deleting a model deletes what belongs to it. It stays in this browser.
- Not faster: anything that is asked for the first time, such as another size of the connector (25 to 60 seconds on a large figure).
- A saved design is as before: same file, same format, and it opens on other computers and in older versions.
- Closing a design that cannot be kept: a second press while the app is still trying to keep it no longer asks a second time.

## Test results

### 2026-12-24 - A large split opens again in seconds (W-12)

- Two real figures (not in the repository), 12 parts each, in Chrome on a shared PC, until all is worked out. Each is one run of the version before and one of this one, not at the same load (figure 1 at 50 to 90 % both; figure 2 at 22 to 70 % before and 55 to 96 % after, so its gain is rather larger than shown):

| | Figure 1 before | Figure 1 now | Figure 2 before | Figure 2 now |
|---|---|---|---|---|
| Opened again, first and second time | 224.9 / 146.9 s | 5.0 / 4.6 s | 158.2 / 147.6 s | 7.3 / 5.7 s |
| Undo / Redo | 34.6 / 49.7 s | 1.0 / 0.9 s | 40.0 / 35.6 s | 1.2 / 1.1 s |
| Undo / Redo right after opening | 34.7 / 48.9 s | 1.0 / 0.9 s | 28.6 / 28.6 s | 1.8 / 1.1 s |
| The connector as it was before | 49.7 s | 0.9 s | 26.1 s | 1.1 s |
| Tab in use / opened again | 1,116 / 1,153 MiB | 1,094 / 708 MiB | 2,075 / 2,074 MiB | 1,044 / 965 MiB |
| Kept in the browser | nothing | 64 MiB | nothing | 139 MiB |

- The same parts: all sums of the parts, steps, names, connectors, ways up, supports and STL are equal between the version before and this one, worked out anew and from what is kept, after both openings (34 sums on figure 1, 35 on figure 2). The 20 files in the saved 3MF are equal within each run.
- Figure 1 was measured before the last correction (which kept connectors are found after Undo); that correction changes no part. The cutting library held 1,047 MiB with figure 2 before and 58 MiB now; with figure 1 it never grew large enough to be let go.
- Found and corrected while measuring: the first Undo after opening figure 2 took 41.5 s, because choices for parts that were no longer there hid the kept connectors; now 1.8 s. The new test fails without the correction.
- PASS in Chrome, `quick-reopen-faults.spec.ts` (7): a bit changed, cut short, one half gone, meshes with a hole, other code; the store emptied, deleted or taken away while a model opens; no room, and a store that refuses everything; two tabs at once; a page closed 0 to 6 s into a cut, while keeping and while opening; the same file smaller, turned or with another connector; a window that forgets. Each time the parts are those of a browser with nothing kept, and nothing is said.
- PASS - unit tests of the splitter, the defaults and the stores (328, 3 skipped), type check, lint of the changed files, production build. Against the built app: `model-split.spec.ts` 52 of 53 in one go; one test ran out of time on the busy PC and passed three times alone. On the development server: the other splitter suites, own shapes and own filaments (55).
- PASS - `split-memory.spec.ts` with a made-up figure of 394,558 triangles: the tab weighs the same after all the work is done a second time (2,076 and 2,159 MiB right after the split by colour, 1,172 and 1,281 after undoing). It now empties the store before each round, or the second would only have read what was kept.
- PASS - once more with the newest version of the app (the ways to lay all parts for a purpose are new in it): figure 2 with all parts laid to look best opens again in 4.5 and 4.2 s, 5.7 and 5.3 s with all supports, load 23 to 32 %; Undo and Redo 1.2 to 1.5 s; all sums and the 20 files of the 3MF equal within the run. Unit tests 352 (3 skipped), `quick-reopen.spec.ts` and `quick-reopen-faults.spec.ts` 8 of 8.
- NOT TESTED: a disk that is really full (Chrome was told to give no more room), and Edge, Firefox and Safari.
- `app.spec.ts`, closing a design that cannot be kept: failed twice on GitHub because the test gave its second answer before the first question had come. Repeated here by making the question 0.4 s late; the test now waits for each question and presses twice. Without the guard in the app it counts two questions, with it one.
