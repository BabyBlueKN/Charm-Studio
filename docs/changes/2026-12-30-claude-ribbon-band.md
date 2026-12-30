## Changelog

### 2026-12-30 No flat back that shows all round

- 3D Splitter: a part wider than 15 mm gets no shallow flat back any more where cut faces would then lie open beside it, such as a bun on a ribbon of about its width. It is cut as before that. Flowers, buttons and other things up to 15 mm wide keep theirs.

## Test results

### 2026-12-30 No flat back that shows all round

- `flatBack.test.ts` (18): a bun of 19 mm on a ribbon of 18 mm lost 15 % of what it covers in skin that shows; with more than 5 % (`flatBack.shown`) it gets no such back now. A button of 18 mm on a wide skirt keeps its own. `worker.flat.test.ts` (4) passed.
- NOT TESTED: no print, no slicing.
