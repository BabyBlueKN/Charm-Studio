## Changelog

### 2026-12-22 - Make lighter: fewer triangles before a cut (CX-45d)

- **New "Make lighter" in the 3D Splitter, beside Enhance.** It joins triangles that lie flat together, for the whole model before any cut. It says how many triangles there were and are, and the farthest the surface moved, as measured. One step to undo. Once the model is cut or has a flat base it is greyed out with the reason; it is made once per model, as the surface would move further each time.
- **The shape stays.** The surface and the edges of colours may move 0.02 mm at most (`splitterDefaults.lighten.moveMm`). This is measured at points on both surfaces, not taken from the library. Where a few places move too far, lose their colour or are not sound, the triangles around them are left as they are and it is tried again; only then is half and a quarter of the tolerance tried. So one hair thinner than the tolerance does not cost the whole model. That 0.02 mm does not show in a print is an estimate: NOT TESTED in print.
- **The colours stay.** Only triangles of one colour are joined. A triangle with several colours painted on it stays a triangle of its own, and a speck stays a speck. The edges of a colour are measured against the edges of the same colour, so that a narrow stripe cannot go unseen. Light and shade within one colour can become a little flatter.
- **It refuses, and changes nothing,** unless the result is a closed, sound model with no new fault, as many shells, and every colour at its area; and when the colours cannot be read, or under 5 % of the triangles would go.
- **Progress and Cancel.** It says which pass it is in and what it does. It runs in a worker of its own: Cancel ends only that, and the model stays open as it was. The button says to expect about a third fewer triangles on a detailed painted figure, and a minute or more.
- **Saved splits.** A new step, `lighten`, which older builds refuse as a whole. It can come only after Enhance and making smooth; the button and the reader go by the same rule. It keeps which triangles were left alone and a print of the result: made again it must give exactly that, or it is refused and the steps after it wait. The `lighter` field of the trial taken out in CX-35b stays refused.
- `asOriginal()` is not used here, on purpose: it wipes the numbers that keep colours apart. With one number for each colour `simplify` takes away as much (249,000 to 18,736 triangles, against 18,604).
- Limits: colours in a picture are looked for at up to 45 places on a triangle, so a finer detail on a large triangle can be missed. Movement is measured at points and middles, not everywhere. A new version of the cutting library may give another result; a saved step then says so.

## Test results

### 2026-12-22 - CX-45d, Windows, Chrome

Full checks on b77b221d, with main up to 9a259aa0 merged in; after it only the memory test and this file changed. Other sessions were running tests on the same machine.

- PASS - types, lint (0 errors; 6 warnings, all in `docs/research/charm-split-studio/experiments/e6-slice.ts`, not part of this change), build.
- FAIL under load, PASS alone - full suite, `npm test -- --maxWorkers=4` beside the Chrome run: 1785 passed, 8 skipped, 1 failed, over its time limit of 120 s and in code this change does not touch: `cutter.test.ts` "any gap between two pieces...", 126 s. Alone, while another session used the processor: 118 s. Alone in the morning: 58 s.
- PASS - Chrome `model-split clean-split a11y`, two workers: 53 tests, 12.0 min. The one for this: a dense ring with a picture is cancelled and stays as it was; made lighter it keeps its red and blue sides, comes out the same when opened again, is greyed out with the reason once made lighter and once cut, and can be done again after undo.
- PASS - `lighten.test.ts`, 20 tests on generated shapes. Among them: hairs thinner than the tolerance, one that comes loose at its foot, specks and a narrow stripe also when their colour is elsewhere, a thin wall on a model that already passes through itself, bodies that touch along an edge, and the three findings of CX-35b.
- PASS - memory, `CHARM_MEMORY=1`, a painted figure made in the test: 697,356 triangles became 75,834 in 67 s and moved 0.0170 mm at most; its six colours keep their shares to four decimals. The library of its worker held 362 MiB, 544 bytes a triangle. Too large to split by colour before, it was then split into 6 parts.
- Measured in the app in Chrome on six dense painted figures that are not in the repository, 150 mm tall, one at a time with nothing else running, on b8b8932e (run again on 96767bab beside other work: the same triangles and movement for all six in 43 to 87 s, and the same words after opening again, in 19 to 45 s):

  | Triangles before | After | Fewer | Time |
  |---|---|---|---|
  | 525,850 | 353,728 | 33 % | 24 s |
  | 672,438 | 430,198 | 36 % | 39 s |
  | 713,788 | 483,316 | 32 % | 46 s |
  | 740,024 | 526,556 | 29 % | 38 s |
  | 829,518 | 514,970 | 38 % | 44 s |
  | 1,109,400 | 783,604 | 29 % | 74 s |

  The surface moved 0.020 mm at most, as measured. Cancel on the largest, at four moments: the model stayed as it was; free again after 4.4 s while its colours were read, and within 0.2 s later on.
- Reviewed by a separate Claude agent that was given the code, in four rounds: REVISE three times, then ACCEPT on e944d1fe. The small point it raised then (Redo after a very late Cancel) was fixed afterwards in b77b221d, which it has not read. All it found is fixed, but for two points left on purpose: a long thin stripe can make it fall back to half the tolerance, which only takes fewer triangles away; and no Cancel is offered while a saved step is made again.
- NOT RUN: slicing and printing. That 0.02 mm does not show in a print stays an estimate.
- Combined on 2026-12-22 with main at 4048c28 (edit dots, sharp corners, tail as its own part), four files by hand, both sides kept. PASS: types, lint, `lighten seamCorners curveCut` (46 tests), the splitter's unit tests (83) and a new one: a model made lighter, then cut along drawn dots and with a foot, reads back whole, and is refused in another order. The lead read the whole change, the fix in b77b221d included, and found nothing that stops it.
- Also here, a fault in Draw dots that is on main since CX-45a: a dot (or none) chosen just after another was dragged lost its place to the dragged one, once the drag had found its last place, so Delete would take the wrong dot away. A choice made since the drag began now stays (`chosenIn` in `split/model.ts`). A new test in `dots.test.ts` fails without it. Likely what failed the dot test in Chrome in CI run 51155341791, on a slow machine; that run did not record which dot was chosen, and the test passed 5 of 5 here before the fix, with and without Make lighter.
