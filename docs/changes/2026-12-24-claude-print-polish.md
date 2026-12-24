## Changelog

### 2026-12-24 - The Print page: a finished look, and its settings (W-65, slice 5)

- **The settings are all on the page, reached by scrolling.** Nothing is behind "More" any longer: speed; order, prime tower, rinsing inside the parts; support, where it stands, from which slope, its gap and dense layers; layer heights, first layer and its speed; walls, filling, pattern, solid layers; seam, smooth top, brim; printer, nozzle and plate. Walls, filling and brim also for one part only.
- **Each starts at the profile.** A changed one is marked and has an arrow back to the value of the profile; "Back to the profile" takes all back and can be undone. Sliders have the number beside them, and the word of Bambu Studio is behind "?". Every end is what the printer and the nozzle can do.
- **My settings:** save what was changed under a name and pick it again for any design or figure.
- **Split figures** have Fast, Balanced and Fine too, and a choice of nozzle and plate.
- **Tested settings stay the start.** Cookie cutters, stamps, handles and locks print as before until something is changed. Then the page says "Not the tested settings", and the file is called `OwnSettings`. Handles and locks keep their own settings in any case.
- **The page:** the plate fills the middle, with its parts near and in their colours. All plates stand above it with a picture that shows what is on them. While Bambu Studio works, that is said in the middle. What the colours of the lines mean lies on the picture. The layers come as near as the print allows. Settings stay in sight beside the layers. Time, filament, changes of colour and what is thrown away are in one line at the button, for all plates together.
- Brims, seams, smoothing and support stay in the design; the other settings are remembered in this browser for each design and each figure.
- No change to the file format.

## Test results

### 2026-12-24 - The Print page: a finished look, and its settings (W-65, slice 5)

- **Sliced with Bambu Studio 02.09.02.65**, in a temporary folder for its settings (`tools/bambu/print-settings-check.ts`, A1, a small figure): 47 checks, all as they should be. "None" for the brim is proven in the file only, since the profile made no brim on this figure either; the fine layers of a cookie set and the kind of plate are proven in the file only too. "Faster" makes the outside wall faster, but not the inside walls and the filling: the filament's flow is the limit. "Small ears" gave no brim at all, so the page does not offer it.
- `ownSettings.test.ts` (19) and `ownPrint.test.ts`: every key in the 3MF for A1 and X2D with 0.2 and 0.4 mm, ends, one part, handles left alone, heights by range, no tower, what is kept in the browser.
- In Chrome, `print-settings.spec.ts`: by mouse and keyboard, the saved file holds what was chosen; back to the profile gives the same settings as before; one part alone; My settings from one design to the next; a figure with another profile, nozzle and plate; nothing cut off at five sizes from 768 to 1440 px, with Verdana, 100 and 125 % letters, both themes; axe. The keyboard keeps its place when a button goes away with what it did.
- `panel-heights.spec.ts`: the panel of a cookie set is 1190 px long in place of 496, as its settings are no longer folded away. How it should print, colours, order and support must be in sight at 1440 x 900 without scrolling.
- `print-tab.spec.ts` as before: with nothing changed the file is the one of the older windows, byte for byte.
- Not tested: a print with any of these settings; the X2D in the slicer; the page on a phone, which has no Print tab.
