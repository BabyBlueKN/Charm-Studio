## Changelog

### 2026-12-15 — Redraw measurement tells near-joins from real problems

- The redraw's gap measurement now sorts each narrow place. The inside of a small loop or ring that would fill in is a hard problem. So are two separate pieces of the drawing running close over a length (the pram's frame over its wheels). A line end stopping a hairline short of the line it meets, and the wedge where one piece's lines meet at a sharp angle, join when printed as drawn: they are listed as a note and no longer trigger redraws.

## Test results

### 2026-12-15 · Near-joins in the redraw measurement (lead, branch `claude/redraw-nearjoin`)

- `packages/contours/test/lineArt.test.ts` (5): a 0.8 mm line end 0.4 mm short of a crossing line is a near-join; a V of one piece is not a problem; a ring with a 0.4 mm inside is; two separate bars 0.4 mm apart still are.
- `apps/web/src/ai/redraw.test.ts` (14): near-join note wording; the server still reports two separate close lines as a hard problem.
- Real drawings remeasured (owner's photos): pram 60 mm 5 → 0 hard places (5 near-joins); sleigh 65 mm 21 → 0 and 73 → 0 (first-run drawing); plaque 65 mm 42 → 3 and 64 → 11. The plaque's remaining places are the reindeer's small spot rings, whose insides are narrower than 0.6 mm and would fill in. 3.2 s per measurement (was 1.5 s).
- `node tools/test-charm-mcp.mjs --browser` (Chrome): all scenarios pass; the teddy stand-in now passes in round 2 with a near-join note.
