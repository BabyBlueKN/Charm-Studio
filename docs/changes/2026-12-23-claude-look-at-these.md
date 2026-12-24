## Changelog

### 2026-12-23 - Print: Look at these (W-65, slice 4)

- **"Look at these"** under the figures of the layers: one short list of what may go wrong with a plate, the worst first, one line each. It says what starts in the air, what bridges too far, what may be knocked over or hardly touches the plate, tips that stay soft, support on skin that shows (split figures), and when much filament is thrown away. What Bambu Studio warns of is there too, in plain words, and not twice. What each means is behind a "?". Nothing found: it says so, and that this is a calculation, not a print.
- **Show me** goes to the layer, brings the view to the place and puts a ring round it; pressed again it goes to the next place of the same kind.
- **Buttons only where the app can put it right:** support where it is switched off, a brim, what the 3D Splitter worked out to keep a part standing, our own support where it marks less, fewer filaments (as before, now in this list), and one part on each plate where that saves 10 g or more.
- All of it is worked out from the lines that will be printed, in the background. The sizes are in `lookDefaults` with their reasons; none has been compared with a print.
- On the Print page the status bar no longer says "No problems found": that check knows the shapes only.

## Test results

### 2026-12-23 - Look at these (Windows, Chrome, Bambu Studio 02.09.02.65)

- Unit tests with made G-code, one that has the fault and one that nearly has it, for each check (`printing/lookFor.test.ts`), the words and savings (`print/looks.test.ts`) and the slicer's warnings (`tools/slicer.test.ts`).
- Browser tests with a stand-in for the server: `e2e/print-look.spec.ts`, 6 pass (list, Show me by mouse and keyboard, "?", buttons, axe, both themes, 1024 x 768, Verdana, letters at 200 %); `print-layers`, `print-tab` and `print-order` pass, so files are as before, byte for byte.
- With the real Bambu Studio (`tools/bambu/look-check.ts`): 14 shapes with and without support, 10 faults found, none false, none missed; the sizes were chosen with the help of the same shapes. Goat, bunny and a name: nothing found. Two real split figures and what was put right after the first run: see the table in PRINT_WORKSPACE.md.
- Time on top of reading: up to 0.4 s for a cookie set, 1.8 to 2.8 s for the largest plate of a figure, up to 4.2 s beside other work.
- Not tested: a print; a phone; other versions of Bambu Studio; plates above 1,430,000 lines.
