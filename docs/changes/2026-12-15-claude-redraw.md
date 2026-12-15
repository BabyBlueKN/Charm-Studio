## Changelog

### 2026-12-15 — Redraw with ChatGPT

- Picture import: "Redraw a photo with ChatGPT". A photo of real cookies plus a sentence ("the brown bear on the bottom left, smaller tie") is redrawn as flat line art by ChatGPT's image model, run through the user's own Codex sign-in on the local companion (`npm run mcp`): no API key. It then opens in the picture import at the chosen size, where the preview shows the exact stamp and cutter before anything is built.
- The redraw follows the owner's house style (`docs/ARTWORK_STYLE.md`, read on every redraw) and the standard's minimums at the chosen size (0.5 mm lines, 0.6 mm gaps, from `@charm-studio/defaults`). The model draws in the photo's orientation and reports the angle that stands the item upright; the panel rotates the whole drawing by it (editable), so a pose such as a tilted head is never redrawn. Each result is kept in `~/.charm-studio/redraws`.

## Test results

### 2026-12-15 · Redraw with ChatGPT (lead, branch `claude/redraw`)

- `apps/web/src/ai/redraw.test.ts` (6): house-style rules parsed (pose and orientation rules present, notes excluded); request and minimums at size in the instruction; angle parsing; spec checks; server with a stand-in Codex returns the picture and angle and keeps a copy; refuses unpaired calls, bad type or size, and a second run at once.
- `node tools/test-charm-mcp.mjs --browser` (Chrome): new redraw scenario with a stand-in Codex (photo, sentence, size 70 mm → redraw shown, rotation −10 read, copy kept → import opens with it → stamp built at 70 mm within 0.01 mm), plus all earlier MCP scenarios. All passed.
- Real runs through Codex (ChatGPT image model, owner's sign-in): the bear from the owner's photo (75 mm), and the sleigh and Happy Holidays plaque from the owner's second photo (65 mm, bag and gold balls left out as asked). Built without errors in 3.1–7.2 s. Redraw against built artwork on the same pixel grid: mean edge shift 0.006–0.022 mm; no line needed thickening.
