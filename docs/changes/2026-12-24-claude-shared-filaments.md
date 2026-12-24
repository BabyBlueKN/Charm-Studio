## Changelog

### 2026-12-24 - The same My filaments and My shapes on the phone and the computer (W-27)

- **Off by default**, with a switch of its own in the settings of the owner's server ([DEPLOYMENT.md](docs/DEPLOYMENT.md)). The lead has reviewed its security (2026-12-24).
- **A filament or a shape that is added, changed or removed on one device is so on the other too.** Both lists are joined, never replaced: for each filament and each shape the later change counts, and what was removed does not come back. The rule is written down in [PHONE_AND_COMPUTER.md](docs/design/PHONE_AND_COMPUTER.md), "The two lists".
- **The first time two filled lists meet, everything stays**, and what is on both is there once.
- **Without a connection both lists work as before** and are joined later by themselves.
- One short line beside each list says "On phone and computer", or that the computer cannot be reached, or that the list there is damaged, with the explanation behind "?". It is there only when this is on. "Save my list", "Open a list", "Save all to a file" and "Add from a file" stay.
- **Phone:** My filaments is first each time the filaments of a part are opened, when there are any.
- The name of a filament for screen readers also tells the number of rolls that is shown.

## Test results

### 2026-12-24 - The same My filaments and My shapes on the phone and the computer (W-27, branch `claude/shared-filaments`)

Windows, Chrome, one worker, temporary folders and made-up rolls only. The lead has read the code that writes and the joining rule and found no fault; the switch is still off.

- `tools/sharedLists.test.ts`, 13 tests: the app's own code on two or three made-up devices against the real folder code. 300 random groupings and orders of the same changes give the same list; 60 random histories of three devices with filaments and 15 of two devices with shapes, with requests and answers that get lost, end with the same list everywhere, the last change of each roll, no shape lost and no removal undone. Also: first joining, a wrong clock by a year, a device away for 40 days, a lost file, a browser that stores nothing.
- `tools/designFolder.test.ts`, 30 tests: the 16 of the designs unchanged, and 14 for the two lists, named with the letters of the table of threats.
- `e2e/shared-lists.spec.ts`, 5 tests on the built app and `tools/host.mjs`: phone 390 x 844 and computer 1024 x 768, joining, removing without a connection, a damaged file, both themes, wide letters on one line, axe. The two tests of `shared-folder.spec.ts` pass as before.
- On the development server, where none of this is offered: `my-filaments`, `my-shapes`, `panel-heights` and `phone-print`, 29 tests, 27 passed at once. Two of `phone-print` (time and layers, light and dark) failed while the computer was busy and passed when run again; what they test was not changed here.
- Unit tests of `state`, `ui`, `printing`, `phone`, `print` and `ai` in `apps/web/src`, `packages/persistence` and `tools`: 871 passed, 1 skipped as before. Three tests of `phone.spec.ts` that touch My shapes and My designs passed. Type check and lint of the changed files pass. The unit tests of `src/split` and of the other packages were not run to the end: nothing there was changed.
- Found and put right: with more than one roll the "×2" on a filament was not part of its name for screen readers (axe).
- NOT RUN: a real phone, Safari, real Tailscale, a full disk, file links on Windows (junctions only), a long list of large shapes on a phone.
