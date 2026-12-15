## Changelog

### 2026-12-15 — Redraw check measures the drawing like the import

- Each redraw is now also measured the way the picture import will build it: traced at the final size after the rotation and checked against the standard's minimum gap (0.6 mm) and line width (0.5 mm). Places where separate lines come closer than the minimum count as hard problems, so the drawing is redrawn with their locations ("at the lower left, middle right"). Thin lines are listed as a note, since the import thickens them. The visual check alone had passed the owner's pram with 5 such places (0.01–0.09 mm).
- `measureLineArt` and `spotWords` in the contours package; the companion runs `apps/web/redrawMeasure.mts` with `node --import tsx`.
- The PNG decoder used by tests moved into the package (`contours/src/pngNode.ts`, Node only, not in the index) and reads grey images too.
- `tools/test-charm-mcp.mjs` opens the picture page through Cookie Studio (the old "Import artwork" button was removed by the W-14 entry change).

## Test results

### 2026-12-15 · Redraw measurement (lead, branch `claude/redraw-gaps`)

- `packages/contours/test/lineArt.test.ts` (4): two lines 0.4 mm apart found with their place; 1.8 mm apart pass; thin lines reported apart; the scale after a 45° rotation; plain-word places.
- `apps/web/src/ai/redraw.test.ts` (11): measurement wording; server with a stand-in Codex drawing two lines about 0.5 mm apart at 70 mm keeps redrawing for 3 rounds and reports the measured problem.
- `node tools/test-charm-mcp.mjs --browser` (Chrome): all scenarios pass; the redraw scenario reports the measured problem after 3 rounds, then previews and builds at 70 mm.
- Measurement time: 1.5 s on the 1254 px pram redraw. Vitest 625 passed; lint, typecheck clean.
