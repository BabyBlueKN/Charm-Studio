## Changelog

### 2026-12-15 — Built-in cookie shape library (owner request)

- **Cookie library in the Add panel:** ready-made cookie designs (outline plus detail lines) in 7 groups:
  - Holidays (Christmas, Halloween, Easter, Valentine's, St Patrick's);
  - Animals; Baby; Birthday & party; Wedding; Nature & food; Everyday.

  It has a search box (names, groups and tags, so "rabbit" finds the bunny) and group chips.
  - Click a shape to open the picture import preview with it. Size, cutter, handle and twist lock are set there as for any picture, then "Add cookie set" builds the set.
  - Drag a shape onto a stamp in the 3D or 2D view to add it there as raised pieces.
- **Where the shapes come from:** each one is drawn new by ChatGPT's image model (through Codex, on the owner's sign-in) from a short description in `tools/library/catalog.json`. The drawings follow the house style in `docs/ARTWORK_STYLE.md` (the photo-only rules left out) and the printable minimums at 75 mm. Nothing is copied from existing cutters.
  - `tools/library/generate.mjs` draws them. It skips shapes already drawn and stops before the Codex 5-hour or weekly limit.
  - `tools/library/build.mjs` traces them with the picture import's own steps (`tools/library/trace.mts`: `traceRaster`, then `thicken` to the standard's minimums) into `apps/web/public/library/<id>.svg` (millimetre SVG, 75 mm longest side). It also writes the index `apps/web/src/library/index.json`. The browser does no tracing.
- **Drawn cute:** the cookies are for babies, toddlers and young children (owner, 2026-12-15). Every shape has soft, rounded, chunky forms, a small happy face where it suits (dot eyes and a small smile on animals, characters, the pumpkin, the ghost), and nothing scary or spiky; Halloween shapes are friendly. The detail stays bold and simple enough to stamp.
- New artwork payload `{ kind: 'library', id }`, for drops; it loads the shipped SVG and adds it like a picture.

## Test results

### 2026-12-15 · Cookie shape library (lead, branch `claude/shape-library`)

- Cute pilot (bunny, pumpkin, drawn after the owner's style note): 47 s and 86 s. Each traced into one outline; thickening added 1.0 and 1.3 mm² at hairline joins, and the pumpkin had 19 stray specks removed.
- First, plain-style pilot (pumpkin, butterfly, bunny; replaced): each drawing took 47–77 s and 6.5k–11.4k tokens, about 1 % of the Codex 5-hour allowance per shape. The trace took 0.4–0.6 s and the thickening 0.2–0.3 s. Each gave exactly one cutter outline, no thickening needed (0 mm² added) and no issues; the SVGs are 10–15 KB.
- `state/cookieLibrary.test.ts`: every indexed shape ships as an SVG of the listed millimetre size, longest side 70–75 mm; ids are unique; search matches names, groups and tags, every word, within a group or across all.
- `e2e/cookie.spec.ts` "cookie library…":
  - search by tag and group, and an empty result;
  - clicking the pumpkin opens the import preview, and adding it builds stamp, cutter and handle with no kernel errors;
  - dragging the bunny onto the stamp in the 2D view adds pieces, and the stamp still builds.
- Full run on the branch: typecheck and lint clean; Vitest 636 passed, 5 skipped; Chrome 82 passed (9.5 min). Shipped so far: 2 of the 95 catalogued shapes (bunny, pumpkin); the rest are drawn after the image model's weekly limit resets.
