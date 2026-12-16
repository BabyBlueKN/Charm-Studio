## Changelog

### One cookie in more sizes

- **Make more sizes** on a finished set, in the Size section (in all tools: "More sizes…"). Tick small, medium or large, or type a size, and see all cookies beside each other at their true sizes. Up to six at a time, added in one undo step; the first cookie stays as it is.
- Each size is made again, not scaled: lines too thin for it are made thicker, words are drawn again by the font, and the stamp is measured until it has the size asked for. Walls, cutting edge, clearances and the place for the handle keep their sizes. Each size has its own stamp and cutter; one handle serves all.
- Pieces with sharp corners no longer get a "too thin" note (a heart had one at every size). Parts that really are thin, or that have no room to grow, are still reported. The check while importing a picture is unchanged.

## Test results

### More sizes, 2026-12-15

- Unit: `setSizes.test.ts` (parts, names, groups, older handles, undo, refusals), `setScale.test.ts` (what follows the size, reaching a size), `cornerTips.test.ts` (gaps and notches), `designOps.test.ts` (a tail with no room to grow is still reported).
- `apps/web/e2e/sizes.spec.ts` (Chrome, 1024 × 768): the goat at 50, 65 and 80 mm measures that to 0.1 mm, with the same cutting edge and the same room between stamp and cutter; a name with two letter sizes; a heart in inches. No part has an error, nothing overlaps, one undo, no accessibility violations in light and dark.
- Time (development server): three goat sizes drawn in 5.4 s and built in 3 s; the jumpsuit photo drawing takes about 8 s a size.
- Sliced: `tools/bambu/start-routes.ts --only sizes` saves the goat as it starts plus small and large. Bambu Studio slices both files without errors with A1 settings: three stamps (29.9 g), and three cutters with the handle (29.7 g).
- The online check found that the size slider moved 26 px when the line under it became shorter (wide font only): Chrome's scroll anchoring, now off in the properties panel.
- Not tested: printing or real dough at the new sizes.
