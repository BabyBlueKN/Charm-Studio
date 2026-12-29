## Changelog

### 2026-12-28: Dark theme in one click, and the owner's wishes after Aimia on the roadmap

- **Light or dark** has its button beside Settings in every tab (W-78a). Before, only the full 3D Editor bar had it. "Automatic" stays under Settings, Colours.
- **Only the part that is cut is shown** (W-76): with a tool open, and while a plan of one part is looked over, all other parts are out of the way. Once it is cut both pieces are there. "Show the other parts" in the tool brings the rest back. Parts hidden by hand stay hidden, and after the tool everything is as it was.
- The start page of the 3D Splitter no longer says that repairs, pegs and other than straight cuts come later: they are there.
- Roadmap: W-75 to W-81 (bulge joint first, cut parts out of the way, clips for the tools, dark theme, filament as a connector, grouping before the cut, a brim that holds small parts).

## Test results

### 2026-12-28: Dark theme switch in every tab and only the part that is cut (branch `claude/aimia-wishes`)

- Types, lint and the short tests clean. Browser tests of every tab: 80 of 82 passed; the two others measured the top bar in the frame before it had fitted itself to a narrower window. The test now waits for that, and passes 6 of 6 times.
