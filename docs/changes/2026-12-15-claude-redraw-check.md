## Changelog

### 2026-12-15 — Redraw checks itself

- Each ChatGPT redraw is now checked against the photo by a second, read-only Codex call before you see it. Missing or extra parts, something you asked to leave out, separate parts touching or closer than the minimum gap, broken circles, wrong orientation or shading count as hard problems: the drawing is redrawn with the checker's fixes, up to 3 rounds. Styling differences are listed as notes and do not loop. The panel shows the round and stage, and the check result next to the drawing.
- Optional "Printed stamp to match": a photo of a printed stamp of the same design becomes the design to follow (mirror handled).
- House style: separate parts stay separate (never touching), and circles and outlines stay complete (owner correction on the pram redraw).
- The companion runs each redraw as a job the panel follows; Cancel stops the running Codex call.

## Test results

### 2026-12-15 · Redraw check loop (lead, branch `claude/redraw-check`)

- `apps/web/src/ai/redraw.test.ts` (9): stamp photo and fixes in the redraw instruction; check instruction (read-only, gap minimum at size); checker JSON parsed and malformed answers refused; server with a stand-in Codex runs draw → check (hard problem) → redraw with fixes and the previous attempt → check (pass), returns the report and keeps the copy; refuses unpaired, bad input, unknown jobs, a second run; cancel frees it.
- `node tools/test-charm-mcp.mjs --browser` (Chrome): the redraw scenario now shows the round, the passed check "after 2 rounds" with one style note, then previews and builds at 70 mm; earlier MCP scenarios pass.
- Real run through Codex on the owner's pram photo and printed stamp (60 mm): 2 rounds, 5.5 min (draw ≈2 min, check ≈25 s each); the result has the frame separate from the wheels and complete wheel circles. The checker first marked the emphasised bar frame's shape as a style note, so emphasised parts now count as hard problems.
