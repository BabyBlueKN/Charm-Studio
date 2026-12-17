## Changelog

### 3D Splitter: let Claude do it

- Claude or Codex can work on the model in the 3D Splitter through the local link (`npm run mcp`), with your own subscription and no key: look at the model from all sides, split off hair, arms or things held in the hands and name them, make spots smooth, mend, hollow, turn and split the parts.
- It compares the colours of the model with your filaments, can look up what is missing on the web, and shows a list with shop pages and prices in the app.
- Every step can be undone. Pictures are only shared after you allow it, for one model. Saving and buying stay with you.
- Only PLA spools are matched to the colours of a figure when you have PLA, so black PET-CF is not proposed for hair. PLA Lite is no longer proposed to buy, as it is not sold everywhere.
- The local link works with the current Codex again: it ended the connection because two required fields were missing from our replies. This also concerns the cookie cutter tools.
- Making a chosen object too small now says so, instead of blaming a repair.

## Test results

### Claude link for the 3D Splitter (2026-12-17, Windows, Chrome)

- `splitContract.test.ts`: what does not fit the schema is refused, only https pages become links, and the bridge passes one request at a time between one window and a client with the right secrets.
- `model-split.spec.ts`: two new tests (light 1440 px, dark 1024 px) with the companion played by the test: no picture before it is allowed, pointing in a picture and in an enlarged one, choosing, letting go, another size, splitting off, old pictures refused, a cut undone, colours, and advice shown as plain words.
- `node tools/test-charm-mcp.mjs`: the real adapter and companion, with and without a window.
- By hand, Claude as the assistant, through the real adapter, on a private figure of 0.7 million triangles: apple and hair split off by pointing (12 and 22 s), the apple mended (1 s), two cuts by itself (25 s); estimated support about 9 cm³ in the end.
- Codex 0.177.4 as the assistant, on a made-up model: looked, checked its choice, split a bump off and named it. Claude Code 2.1.347 connects; a whole job was not run in it.
- Not done: no purchase page was looked up through the link; nothing was sliced or printed.
