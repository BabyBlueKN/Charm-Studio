## Changelog

### Splitting engine, first slice (not in the app yet)

New package `packages/mesh` for imported models. It checks a model and names its faults, cuts it with a straight plane everywhere or only at chosen places, and proves each result before returning it: closed, volume kept, surface unmoved, cut face flat, each part on its side, hollows in the right part, nothing crossing. Nothing visible changes in Charm Studio.

## Test results

### Splitting engine (`packages/mesh`)

- 49 new tests pass: exact volumes, chosen places, hollow models, separate and touching bodies, random models against counted answers (fixed seeds), 100 cuts without growing memory, and planted faults for the check and the gates. All project unit tests (1,051), typecheck, lint and build pass. Browser tests were not run locally.
- Independent review by a second agent before merging: 10 findings in the first round and 5 in the second (two of them caused by the first fixes), all fixed with regression tests. Worst two: an inlay that exactly fills its hole was fused with the plate, and overlapping bodies with flush faces were called sound. A plane level with a flat face, tip or ridge now moves by 0.005 mm (a few times that if needed), for each body by itself, and the result says so; when one body has both a top and an underside at that height, the cut is refused with a reason.
- Six private figures at full size (526k to 1.1M triangles), two planes each: all 12 cuts pass every gate. Volume error at most 6e-9, surface moved at most 0.000004 mm, no crossings. 2.5 to 7.8 s per cut, in Node. Also 13 heights on each figure: 78 of 78 pass.
- Not met: the check takes 4 to 6 s for 1.1M triangles (wanted 3 s for 1M).
- Six simplified copies of the same figures (262k triangles) contain doubled triangles and are refused, as intended. There is no repair yet.
- Not tested: in a browser, in a worker, in a slicer, printed. The gates do not use the cutting library; the check uses it to find shared space.
