## Changelog

### 2026-12-29 Pictures with thin lines are ready sooner

- A picture is traced at two sizes before its size is right. The second one now begins almost at once, beside the first: where the finished outer edge will be can be told within a few hundredths of a second. When that was not good enough, the second begins again as soon as the lines have grown, as it did before.
- Thin lines: an attempt to make room that begins exactly like an earlier one is not made again (the jumpsuit at 50 mm made each of two attempts three times), lines that are far apart are no longer measured to the last digit in every round, and an attempt that failed is no longer drawn and checked in full.
- The lines are the same as before, to the last digit, for the same size of trace.

## Test results

### 2026-12-29 Pictures with thin lines are ready sooner

- Before and after compared to the last digit (lines, thickened lines, outer edge and the check): the same in all 66 cases, 60 made-up drawings and the jumpsuit and the goat at 50, 65 and 80 mm; and for the jumpsuit at 44 and 59 mm and the goat at 59 mm.
- Processor time of the thickening, jumpsuit at 59 mm: 13 s before, 7 to 8 s now; at 80 mm 5.4 s before, 4 s now.
- New tests: an attempt is not made again (fails without the change), the outer edge is known beforehand within 0.02 mm, the second size begins before the first is done, and begins again when a better answer comes.
- In Chrome from the picture to the finished set, jumpsuit at 65 mm, on a computer busy with other work, in turns: 26.6 and 30.8 s before, 20.7 and 18.5 s now. The aim of 15 s is not reached there. An idle computer was not measured.
- Not run here: the whole test suite (GitHub runs it), slicing, a print.
