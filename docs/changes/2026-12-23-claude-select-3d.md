## Changelog

### 2026-12-23 · The chosen piece stands out in the 3D view (W-67, branch `claude/select-3d`)

Owner: "in the 3D view, it's kinda hard to know what is being selected, as the whole raised outlines seem to be highlighted".

- A chosen piece of the picture is coloured whole in the 3D view, top and walls, in the chosen colour of the 2D view. Engraved stamps show the whole recess. On the cookie preview the same piece has the same colour.
- The stamp loses its bright outline while pieces are chosen, and is outlined again when the stamp itself is chosen. A stamp in nearly the chosen colour (the usual blue) turns pale meanwhile, so the piece stands out; its real colour comes back with the outline.
- The piece under the pointer is filled in a lighter colour with a line round its top. A click chooses exactly what was lit, also on a wall, which used to choose the whole stamp, and with its group.
- Width and height of the chosen pieces show with their lines, the numbers and the unit of the 2D view. As there, they do not depend on the Dimensions switch. The labels slide along their lines, clear of the sliders and the buttons.
- A second click on the only chosen piece, or Escape, lets it go and keeps the stamp chosen. In the 3D view Escape used to let go of the stamp as well.
- How: `packages/render/src/pieceTint.ts` paints the pieces flat into a small picture and draws the part's own triangles once more where that picture says so. No solid is rebuilt and no triangle is sorted. Colours in `ui/pieceLook.ts`, pointing and choosing in `ui/pieceView.ts`.

## Test results

### 2026-12-23 · Chosen piece in the 3D view (W-67)

