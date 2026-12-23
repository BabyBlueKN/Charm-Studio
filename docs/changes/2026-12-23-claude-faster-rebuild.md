## Changelog

### 2026-12-23 — Faster edits of cookie sets (W-12)

- A change of a cookie cutter, and of the size or shape of its cookie, shows sooner: the search for the nearest wall, most of the work of a cutter, stops as soon as nothing nearer can follow. The cutter is the same, face for face.
- Every edit with a picture's stamp selected answers sooner, and making a picture's pieces editable is faster: ids are drawn from random bytes fetched in blocks instead of one browser call for each.
- Undo and redo no longer make a mesh that the 3D view still holds.

## Test results

### 2026-12-23 · Work of small edits (lead's worker, branch `claude/faster-rebuild`)

What was already in place, by count: an edit builds only the part it changes (0 parts for a move, 1 for a stamp, a cutter or an object, with one set or three), and only that part's mesh is sent back. The document sent to the kernel is 124 KB with one jumpsuit set and 371 KB with three. These counts are unchanged.

`PERF=1 e2e/edit-work.perf.spec.ts` (new; jumpsuit set and a box, then three sets of different heights; Chrome, dev server, median of 5; total with the kernel's share in brackets, ms). Before and after ran one after the other; the computer was in use by others, so times vary by up to a third or more between runs.

| Edit | 1 set before | 1 set after | 3 sets before | 3 sets after |
| --- | ---: | ---: | ---: | ---: |
| Move the stamp | 267 (1) | 203 (1) | 288 (3) | 198 (6) |
| Stamp height | 580 (301) | 645 (377) | 681 (336) | 525 (307) |
| Undo | 544 (245) | 351 (149) | 703 (292) | 358 (149) |
| Redo | 529 (226) | 369 (170) | 565 (232) | 354 (156) |
| Cutter height | 1074 (853) | 425 (316) | 1089 (828) | 406 (289) |
| Box size | 189 (5) | 62 (5) | 238 (6) | 89 (5) |

`PERF=1 e2e/cookie-edit.perf.spec.ts`, four runs each, alternating, range in ms: make pieces editable 1920 to 3480 before, 1352 to 1735 after. No gain in the others: build the set 1835 to 2669 and 1904 to 2625; height of one piece 469 to 884 and 680 to 1237; move of one piece 1082 to 1544 and 1481 to 1548 (its time is the draft of the neighbouring walls). The lowest numbers before are from the first run, when the computer was quieter. One of the four later runs went over that file's 1200 ms limit for a height (1237 ms), so that run failed.

Same geometry: `edit-rebuild.test.ts` compares every step (move, turn, heights, one shape of the artwork, sizes, undo, redo, copy, delete, printer, handle size, no handle) with a fresh full rebuild: volume, bounds, display triangles and export triangles are equal. `nearest.test.ts` compares the search and whole cutters with a look at every wall. Before it was written, seven cutter settings on the jumpsuit gave the same text, digit for digit, as the code on main.
