## Changelog

### 2026-12-23 - As little scrolling as possible (W-69)

- **One "?" for the whole app.** What a control is and how it works stands behind a small round "?" beside its name. It opens with a click, a tap, Enter or Space, and closes with Escape, a click elsewhere or on it again. Warnings, faults, results and limits stay in sight.
- **Cookie Cutter has one panel.** The list of parts is small on top, the settings of the chosen part are below it. With nothing chosen it shows the settings of the whole set. "Save as my shape" and the looks are in "More settings"; "Lock" and "Name" of a piece are in the "..." menu of its row.
- **The inside of a piece says what applies:** "As drawn" reads as chosen when nothing was changed, and pieces that differ say "Mixed".
- **The 3D Splitter has four steps:** Prepare, Cut, Join, Print. The parts stay on top; one joint opens at a time.
- **Print, saving, settings and names are lower.** Choices take one row each, the filament and cost card is folded with the weight in its title, fonts stand in three columns.
- **3D Editor:** X, Y and Z in one row for the position; "Exact measurement" and "Filament" are folded, with the filament in the title.
- **Filaments page:** the list and the colours of the chosen filament stand side by side.
- **Phone:** lower cards, so that more of a page is seen at once.
- **A piece clicked while a line slider is still working stays the chosen one.** Before, the choice jumped back to the piece the slider had changed.

## Test results

### 2026-12-23 - As little scrolling as possible (W-69)

- Height of the content as a share of the height seen, before and after, at 1440 x 900: chosen stamp 1.68, now fits; cutter 1.27, now fits; words 2.33, now 1.34; saving 1.47, now fits; Settings, Look 1.88, now fits; a box in the 3D Editor 2.30, now 1.03; a stamp there 1.56, now 1.29; Prepare in the 3D Splitter 3.22, now fits; a plan with 16 parts 6.11, now 1.33; a joint with a peg 4.55, now 1.03; filaments of a model 5.84, now 1.35.
- At 1024 x 768: chosen stamp 2.03, now 1.25; words 2.82, now 1.68; a joint with a peg 5.45, now 1.28; a plan with 16 parts 7.33, now 1.61; filaments of a model 7.01, now 1.68; the filaments page 2.20, still about 2.
- Not much shorter: the gallery of shapes and the Add panel, which are lists of pictures.
- `lineRace.test.ts`: another piece is clicked while the first one is being worked out; it failed before the fix.
- `help-mark.spec.ts` opens and closes the mark by mouse, keyboard and touch, at the edge of the window, with axe in both themes. `panel-heights.spec.ts` fails when a panel grows by more than a tenth.
- Measured with made-up shapes, the goat picture and wide letters (Verdana). Not looked at on a real iPhone.
- After GitHub's first run (its letters are wider): in a window under 1100 px the picture has half the room again beside the 3D view (the place of the panel had been taken off twice), the size of the Eraser and of Push hangs from the bar and never lies over it, and with letters at 125 % no label or number of the panel and of the splitter's steps is cut off. Checked with Verdana and with the usual font: `small-windows.spec.ts`, `picture-tools.spec.ts` (one new test), `simple-properties.spec.ts`, the page test of `visual.spec.ts`.
