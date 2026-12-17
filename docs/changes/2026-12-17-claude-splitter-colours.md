## Changelog

### 3D Splitter: save the parts as one Bambu Studio project, with colours

- "Save for Bambu Studio" under "Colours and filaments": all parts on plates, with the filaments the colours were matched to (yours, or the nearest to buy), PLA settings for a 0.4 mm nozzle and supports on. Choose the printer first.
- "One for each part": each part prints in the colour it has most of, and parts of one colour share a plate, so no plate changes filament. "Painted like the model": the triangles keep their colours; patches under 2 mm² take the colour around them.
- Says how many plates there are, which change filament, and which need more than the 4 colours one AMS holds.
- Nothing is scaled: a part too big for the printer stops the save with its name.
- New in `@charm-studio/bambu3mf`: `buildFigureProject`, painted triangles (`paint_color`) in the writer. `@charm-studio/mesh`: `withoutSpecks`.

## Test results

### 3D Splitter colours project

- Unit tests: 526 passed (mesh, bambu3mf, web, defaults), including Bambu's paint marks, plates per colour, too-large parts, spools per colour and specks.
- Browser: "which filaments" 2/2 (light 1440 px, dark 1024 px), saving both kinds and reading the files.
- Bambu Studio 02.09.02.65, command line, sliced without errors: three balls, A1 and X2D. On the A1 the painted ball took 186 min and 49 g (83 filament changes); the same ball in one colour 39 min and 13 g. Princess figure (0.7 M triangles, 2 parts) saved in 7 s (one colour) and 8 s (painted). Sliced on the A1: one colour per part 1 plate, 235 min, 128 g, no filament change; painted 2 plates, 1606 + 835 min, 573 g, 882 + 400 changes.
- Not done: nothing printed; not opened in the Bambu Studio window; the 2 mm² limit chosen by eye.
