## Changelog

### Splitting engine, first slice (not in the app yet)

New package `packages/mesh` for imported models. It checks a model and names its faults, cuts it with a straight plane everywhere or only at chosen places, and proves each result before returning it: closed, volume kept, surface unmoved, cut face flat, nothing crossing. Nothing visible changes in Charm Studio.

## Test results

### Splitting engine (`packages/mesh`)

- 24 new tests pass: exact volumes, chosen places, hollow models, separate bodies, 40 random slanted cuts (fixed seed), 100 cuts without growing memory, and planted faults for the check and for every gate. All project unit tests (1,026), typecheck, lint and build pass. Browser tests were not run locally.
- Six private figures at full size (526k to 1.1M triangles), two planes each: all 12 cuts pass every gate. Volume error at most 6e-9, surface moved at most 0.000004 mm, no crossings. 2.8 to 6.2 s per cut, in Node.
- Not met: the check takes 5.8 s for 1.1M triangles (wanted 3 s for 1M).
- Six simplified copies of the same figures (262k triangles) contain doubled triangles and are refused, as intended. There is no repair yet.
- Not tested: in a browser, in a worker, in a slicer, printed. The gates do not use the cutting library but were written by the same author.
