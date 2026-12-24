## Changelog

### 2026-12-23 · The chosen piece stands out in the 3D view (W-67, branch `claude/select-3d`)

Owner: "in the 3D view, it's kinda hard to know what is being selected, as the whole raised outlines seem to be highlighted".

- A chosen piece of the picture is coloured whole in the 3D view, top and walls, in the chosen colour of the 2D view. Engraved stamps show the whole recess. On the cookie preview the same piece has the same colour.
- The stamp loses its bright outline while pieces are chosen, and is outlined again when the stamp itself is chosen. A stamp in nearly the chosen colour (the usual blue) turns pale meanwhile, so the piece stands out; its real colour comes back with the outline.
- The piece under the pointer is filled in a lighter colour with a line round its top. A click chooses exactly what was lit, also on a wall, which used to choose the whole stamp, and with its group.
- Width and height of the chosen pieces show with their lines, the numbers and the unit of the 2D view. As there, they do not depend on the Dimensions switch. The labels slide along their lines, clear of the sliders and the buttons, and lie on the side of the piece away from its neighbours.
- Sizes written in the 3D and the 2D view have one decimal, two below a millimetre (an inch one more). Only the writing is rounded.
- The box with the sliders goes beside the picture when there is room, instead of over it.
- A second click on the only chosen piece, or Escape, lets it go and keeps the stamp chosen. In the 3D view Escape used to let go of the stamp as well.
- In the full 3D view Delete, the arrows and Ctrl+D act on the chosen piece. They acted on its whole stamp, so Delete took the stamp away. The arrows move the piece as it is seen, although the stamp is the mirrored picture.
- How: `packages/render/src/pieceTint.ts` paints the pieces flat into a small picture and draws the part's own triangles once more where that picture says so. No solid is rebuilt and no triangle is sorted. Colours in `ui/pieceLook.ts`, pointing and choosing in `ui/pieceView.ts`.

## Test results

### 2026-12-23 · Chosen piece in the 3D view (W-67)


- Typecheck and lint clean. Unit suites of `packages/render` and `apps/web`: 927 passed, 4 skipped.
- Before main was joined: 215 browser tests passed, with the splitter and the lessons among them. After it: 135 browser tests of the views, pieces, picture tools, sizes, phone and lessons, 131 passed, 2 skipped, 2 failed. The two that failed (inches) ran on a development server whose files had been changed under it; both passed on a fresh one.
- The goat at 65 mm, development build, before the sizes moved to the free side: pointing 0.5 to 1.7 ms (32 ms the first time), choosing 33 to 44 ms (about 60 ms the first two times), of which the 3D view takes about 2 ms.
