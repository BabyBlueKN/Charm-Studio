## Changelog

### 2026-12-23 A dome printed tilted, with its own support (CX-58, engine only)

Owner, 2026-12-23: "Ideally the top shell should be printed at 45* to minimize layer lines on the top shell. Can it be done with custom support ?" Nothing in the app shows this yet. NOT TESTED: nothing has been printed.

- `shellWay` turns a dome with a hidden cut face by `tiltDeg` (45) from lying on its opening. Of 24 ways round it takes those with least skin near level, and of these the one with fewest marks. It answers "not worth it", with the reason, for half a ball (some place always faces up), a part that is too high or too small, one without a wide hidden face, and one that no support of ours was found for.
- Its support is made with the part: thin walls with a narrow top one empty layer below what has to be held, on legs with pointed arches, with ribs, pads and bars between them as one foot. Small necks go into flat places of the hidden face only, away from edges, holes and all that the caller keeps free (pins). It lies wholly below the part, so it comes away downward.
- The result gives the part with its support, the way, the marks on finished and hidden faces in mm², the filament and a plain sentence.
- Values in `shellWayDefaults`.

## Test results

### 2026-12-23 CX-58 a dome printed tilted (branch `claude/shell-45`)

Windows, Node 26. Self-review only. Slices on the command line of Bambu Studio, A1, 0.4 mm nozzle, 0.20 mm Standard, PLA Basic; the marks of the slicer's support read from its G-code. A private shell of about 104 x 111 mm, with a peg hole and two pins 5.5 mm wide put on for the test.

| Way | Skin flatter than 25° / 10°, mm² | Widest steps (a twentieth of the skin has wider), mm | Marks of the slicer's support, skin / hidden, mm² | High, mm | Filament | Time |
|---|---|---|---|---|---|---|
| on its opening | 2691 / 550 | 0.80 | 501 / 2416 | 59 | 80.7 g | 3 h 36 |
| tilted 30° | 1351 / 95 | 0.49 | 407 / 2049 | 76 | 82.1 g | 3 h 44 |
| tilted 45° | 958 / 30 | 0.42 | 373 / 486 | 89 | 75.2 g | 3 h 00 |
| tilted 60° | 795 / 25 | 0.38 | 258 / 322 | 102 | 73.2 g | 2 h 46 |
| tilted 45°, other end low | 1117 / 166 | 0.45 | 428 / 433 | 89 | 76.0 g | 2 h 57 |
| standing, as the app lays it now | 381 / 45 | 0.28 | 222 / 103 | 116 | 71.9 g | 2 h 39 |
| **tilted 45°, own support, slicer's off** | 958 / 30 | 0.42 | about 76 / 68, by our own estimate, and 7 on the plate | 89 | 85.3 g | 3 h 33 |

- So 45° takes 64 % of the near-level skin away against lying on the opening, but the way the app has now, nearly upright, has finer steps still; what 45° with our support wins there is fewer marks (about 76 against 222 mm²) and a lower part, for 13 g and 54 min more. None of the ways stands without support, by the estimate of `stand.ts`; with its own support the tilted shell does.
- With the slicer's support off, the G-code was searched layer by layer for what begins with nothing in the two layers below: three spots, 3.2 mm² in the second layer, 0.7 and 0.2 mm² further up; without our support there were five, up to 2.1 mm². 8 mm² in all lie more than 3 mm from what is below, against 31. The command line gave no warning but one about timelapse; the window of Bambu Studio was not opened.
- Another seam of the same shell: worth it, about 40 mm² of finished skin, nothing starts in the air, 19 mm² more than 3 mm out, 89.4 g and 3 h 54. A belly plate of another figure: worth it, nothing starts in the air, 13.6 g and 46 min against 11.7 g and 29 min flat on its back, where it needs no support. All other parts of two figures: not worth it, with a reason.
- At 75° and 85° no support of ours was found that holds the shell.
- Unit tests on made-up domes: the angle, finer steps, a closed solid in one piece with nothing of the part lost, contact at the necks only, no neck where it is told to keep off, and four parts that are not worth it. A shell of 180 000 triangles takes 8 to 10 s.

Open: a print. Whether the walls of 0.84 mm stand up to 70 mm high, whether the necks break clean, how the rim looks one layer above a wall, and whether the lowest points of the rim hold on the plate with one layer round them.
