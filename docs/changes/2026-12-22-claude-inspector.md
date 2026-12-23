## Changelog

### 2026-12-22 The properties show the words, the piece or the side you click (W-14)

- Text: the words, the font, the letter size and the letter spacing are in the properties of a text stamp and of 3D text, in the Cookie Cutter and in the 3D Editor. Typing a word is one undo step. Curves, thicker lines and the font pictures are one button away ("More text settings"). When a font has no letters for what was typed, the panel says so and the design keeps its words.
- Letters that were taken apart into pieces are not redrawn from the panel, because that would throw the pieces' changes away. The panel says so and leads to the text page.
- A piece or line of the picture in the Cookie Cutter also has its place in mm and mirror, and a single drawn line has its exact width. In the 3D Editor a chosen piece now has the panel to itself; the settings of the whole stamp are one step back.
- A side of a part (3D Editor): click a part, then click one of its sides. The side is tinted, and the panel says what it is and how big it is, with Sketch on it, Measure from here, Put it on the plate, Round its edges and Hollow from here. What cannot be done from that side says why. Escape goes back to the part.
- Several parts: Solid and Hole are shown only when every chosen part can be both.
- The height of a piece is no longer also a number box in the bar over the 2D drawing.
- The way back above a piece's name is no longer half covered by the heading.
- The project format, the cookie standard and all defaults are unchanged.
- **The AI button steps aside for the bar over a chosen stamp** (Edit, Replace, Sizes). In a window about 1024 px wide it lay on top of "Sizes", which could then not be clicked.

## Test results

### 2026-12-22 W-14 properties for words, pieces and sides (branch `claude/inspector`)

Windows, Chrome, port 5198, two workers, on a PC shared with four other workers. Self-review only.

- Unit tests: `apps/web/src` and `packages/render` 641 passed, 0 failed. New ones cover which panel is shown, what a chosen side is called (also turned and mirrored) and which triangles belong to it. `packages/mesh` is not changed here. In its last run 3 tests failed (545 passed with `packages/render`): two ran out of time and one speed limit was missed by 63 ms, with the processor fully loaded. They were not seen to pass on this PC today, so the CI run decides. Typecheck, lint on the changed files and the production build pass.
- Playwright, `inspector`: 6 passed. Words, font, size and spacing changed in the panel for a stamp and for 3D text, with undo and no letters; a shape and a drawn line; a flat and a curved side with each button; several parts. With axe on the panels.
- Playwright, related specs: 130 passed, 10 skipped, 0 failed over the picture, text, cookie, menu, lessons, assistant, accessibility, visual and workspace specs. That run was before the tint of the chosen side was added.
- `sizes`: 3 of 4 fail. The round AI button lies over the Sizes button at that window size. The one that was tried without this change fails in the same way.
- NOT RUN: Firefox and Safari, a real touch screen, slicing and printing. A side can be chosen with the pointer only.
- `sizes.spec.ts` failed on Windows at 1024 px with the AI button over "Sizes" and passed on GitHub, where the letters are narrower. A new test there measures both at five widths from 900 to 1440 px.
