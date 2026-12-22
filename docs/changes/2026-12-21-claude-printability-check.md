## Changelog

### 2026-12-21 Printability check, analysis core (W-62a)

- **New in `packages/mesh`: `printCheck(mesh, down, sizes)`** tells where a part prints badly without support, as it stands or with another side down. It is an estimate on the mesh, like Way up. It is not a measurement, it changes nothing, and it has not been compared with a slicer. It is pure and synchronous, so it can run in a worker. There is no UI yet; W-62b adds it.
- It returns a class for every triangle (fine, overhang, bridge, island start, on the plate), a list of issues and totals. Each issue has its kind, warn or fail, area, height above the plate, centre, triangles and a plain note. `ok` means that nothing fails; warnings may remain.
- **Overhangs:** surfaces that face down and lean over more than `overhangDeg` from upright. They are not counted on the plate, or where they lie on another body or inside one. Touching triangles form one patch. A patch fails when it has at least `minIslandMm2` of nearly flat surface (`flatDeg`, 80°) that is not a bridge. Otherwise it is a warning.
- **Bridges:** a nearly flat patch facing down whose lines across are held at both ends, where the surface beyond goes on downwards. The span is the narrowest way across between the holds. A span up to `bridgeWarnMm` is fine and not listed. A longer span warns, and one over `bridgeMaxMm` fails.
- **Islands:** slices `layerMm` apart are followed upwards through the surface between them. An outline that is joined to nothing below and does not overlap the slice below starts in mid-air: it fails. Parts that only touch, and a pillar that rises from a floor, count as held. What grows from an island stays one island until it joins something held.
- Closed rooms inside (inner shells) are handled. Their ceilings are judged like any other surface, and their issues say that support could not be taken out there.
- **Defaults:** `printCheckDefaults` in `packages/defaults`: overhang 45°, nearly flat from 80°, layer 0.2 mm, bridge warning over 10 mm, bridge failure over 25 mm, smallest island or patch 0.5 mm², on the plate within 0.15 mm. They are starting values and NOT TESTED in print.

### 2026-12-21 Printability check: review fixes (W-62a)

- **No false island for a fine body sunk into another.** To see whether a new outline overlaps the slice below, the check steps just inside it from a few of its segments. It skipped segments shorter than 4 µm, and on a fine mesh every one it picked could be that short, so a ball sunk 1 mm into a slab was marked as an island. Now it takes the next segment that is long enough, and an outline of only short segments is tested at its own corners.
- **Faster and smaller with long slanted triangles.** To find what lies under a surface, triangles are sorted into a grid. Each slanted triangle went into every cell of its box, so long ones across the whole part filled the grid many times over. Now each goes only into the cells it covers, row by row. The result is the same on every case compared.

## Test results

### 2026-12-21 Printability check (W-62a), CI only

- This workspace had no dependencies installed and no network for installing them, so typecheck, ESLint, Vitest and the build ran only in GitHub CI on the pull request (#180).
- CI run 50839393263 on commit 5bb4532, `test` job: passed. ESLint had 0 errors; its 6 warnings are in an older research file. `fold-changes --check`, typecheck, the build and the production smoke test all passed. Vitest: 1491 passed and 6 skipped, with `printability.test.ts` at 14 of 14 in 341 ms.
- Before CI, the module and its test ran in Node 22 with type stripping, against simple local stand-ins for Vitest's matchers and earcut. All 14 tests passed. This was a self-check, not independent verification. Turning off the overlap test, the slope hold or the resting check each made at least one test fail.
- `packages/mesh/test/printability.test.ts` covers these cases:
  - a box on the plate and a box alone in the air: no issues;
  - a second box in mid-air: an island at 15 mm;
  - a block hanging from a beam in one shell: an island at 10 mm, with 10 mm bridges beside it;
  - a pillar in a cup: no island;
  - a T: an overhang failure under its arms, none upside down, and the same classes from a triangle soup;
  - bridges of 8, 15, 20 and 30 mm, also turned 0.5 rad: fine, warning, warning and failure;
  - a 45° chamfer: fine at 45°, a warning at 40°, a failure with `flatDeg` 44;
  - a ball: overhang only on its lower part, and on the upper part when turned over;
  - a closed room: its ceiling is a 20 mm bridge inside;
  - parts resting on or in another body: fine;
  - a standing ring, coarse and fine: the same judgement;
  - non-default sizes for every field;
  - bad input.
- Speed in Node 22 on the cloud workspace, single thread: about 0.2 s for a ball of 101,760 triangles and 0.25 to 0.36 s for a ball, a tilted ball and a standing ring of 201,600 triangles each. The test bound is 5 s for the 101,760-triangle ball. Speed has not been measured in a browser worker.
- **NOT RUN:** comparison with Bambu Studio's support or bridge detection, and any print. The thresholds are rules of thumb and lead defaults, not measured.

### 2026-12-21 Printability check review fixes (W-62a), local

- Windows 11, Node 26.15, Vitest 5.1.2, single thread. `npx tsc -p tsconfig.json --noEmit`: clean. `npm run lint`: 0 errors, the 6 older warnings. `node tools/fold-changes.mjs --check`: valid. Vitest `printability.test.ts`: 17 of 17. The island test fails on the code before the fix, and the sheet test took 37 s there.
- **False island**, a slab 150 x 150 x 5 mm with a separate ball of radius 20 sunk 1 mm into it, centre at 24.05, 24.1 and 24.2 mm. With 320 steps around (408,332 triangles), before: an island of 1256.6 mm² at all three heights; after: no island, an overhang warning only. With 96 to 240 steps around, before: the island at 24.1 mm. The test checks 96 and 320 steps at 24.1 mm.
- **Long slanted triangles**, a sheet of 50,000 slivers 141 mm long across the whole part beside a 5 mm block (two shells, so the resting check runs):

  | Sheet height | Before | After |
  | --- | --- | --- |
  | 100 mm | 23.5 s, peak memory 2161 MB | 2.9 s, 291 MB |
  | 50 mm | 21.7 s, 2170 MB | 1.9 s, 291 MB |
  | 20 mm | 20.0 s, 2158 MB | 1.2 s, 264 MB |

  Peak memory is the Vitest worker's `maxRSS`. At 100 mm the resting check itself went from about 10 s to 0.67 s; most of what is left is slicing, since every slice crosses every sliver. A test counts the cells of one sliver from corner to corner of a 200 x 200 grid: at most 600, where its box would be 40,000, with every point of a triangle in a cell it was put in. A second test checks the 20 mm sheet with a loose bound of 20 s; it took 1.2 to 1.6 s alone and 3.3 to 6.1 s with the whole mesh suite running beside it. The whole `packages/mesh` suite: 229 of 229.
- The new grid gave the same class for every triangle as the old one on 16 cases: balls, boxes and a ring resting on or in slabs, each in four turns.
