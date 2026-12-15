## Changelog

### 2026-12-15 — Several cookies from one redraw request

- "Redraw with ChatGPT" now makes each separate cookie the request asks for ("create 2 separate cookie cutters from this image, ignore the gray bag"), up to 4. A first read-only step lists the cookies, each with its own instruction; each is then drawn, checked and measured on its own. One request still gives one cookie.
- The check is less strict, after a real run on the owner's sleigh and plaque photo: both drawings were good, but the checker had called ordinary shape differences "emphasised" (the request stressed nothing) and used all 3 rounds (16 min). Only parts the request itself stresses ("especially", "exactly") count as hard now; other shape differences are style notes. The measured fix also says to draw small rings and loops as solid dots when their inside is too narrow.
- A round that does not reduce the problems ends the loop, and the best attempt is kept, not the last.
- The panel shows a card per cookie (drawing, rotation, check report, Preview). After previewing one, the others stay on the picture page while the app is open. A cookie that fails is reported without losing the others.

## Test results

### 2026-12-15 · Several cookies per redraw (lead, branch `claude/redraw-items`)

- `apps/web/src/ai/redraw.test.ts` (14): stops after a round without progress and returns the best attempt; planning instruction and parser (two items, at most 4, whole request on a bad answer); server with a stand-in Codex draws two cookies, each with its own instruction and kept file; planning runs read-only on the photo first.
- `node tools/test-charm-mcp.mjs --browser` (Chrome): all scenarios pass, with the planning step in the redraw.
- Vitest 627 passed; lint, typecheck clean.
- Real runs through Codex on the owner's sleigh and plaque photo, request "create 2 separate cookie cutters from this image, ignore the gray bag on the bottom left, ignore the gold balls", 65 mm: planning found both ("Christmas Sleigh", "Reindeer Holiday Plaque"). Before the tuning: 16 min, 10 to 12 hard problems each, mostly shape nitpicks marked "emphasised". After: 12 min; checker hard problems 0 (sleigh) and 1 (plaque: small flecks near the antlers missing); measured tight places 73 → 21 and 64 → 42. Both drawings are clean and usable; most remaining measured places are line ends stopping a hairline short of the line they meet (they merge when printed, as intended). Telling those near-joins apart from separate parts about to touch is open.
