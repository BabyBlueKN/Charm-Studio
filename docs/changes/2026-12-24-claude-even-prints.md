## Changelog

### 2026-12-24 - Print: even prints for figures (W-70c)

- **Even gloss** for split figures, off at first, for all parts or one: the outside walls at one slow speed, so that they shine the same all over. The extra time stands beside the switch before one chooses. It is not shown where the profile is that slow already (Fine).
- **Go around walls** is on from the start for split figures and can be turned off: about half as many avoidable moves over outside walls, for at most 1 % more time.
- **"Tip may stay soft"** now says what helps: something wider and as tall beside it. A second one of the same hardly does. Buttons for "print two" and a slower end were measured and left out.
- Cookie cutters, stamps, handles, locks and designs are saved as before. No change to the file format.

## Test results

### 2026-12-24 - Print: even prints for figures (W-70c)

- **Sliced with Bambu Studio 02.09.02.65, nothing printed** (`tools/bambu/even-check.ts`, two real split figures, A1, 0.4 mm, Balanced, in three orders): with even gloss 83 to 91 % of the outside wall runs at one speed (70 to 85 % before), and steps of over 20 mm/s from layer to layer fall from 10 to 49 down to 2 to 5, for 2 to 3 % more time painted, 9 and 13 % in one colour each. Going around walls: 43 to 50 % fewer avoidable moves over outside walls, 0.3 to 1 % more time, the same weight. Gyroid took 16 and 23 % more time for 4 and 5 % fewer such moves, so it is not the start.
- **The extra time shown** is our estimate times what was measured: from 20 % too low to 27 % too high on the six plate sets it was matched to; not checked on another figure.
- **Soft tips:** see the table in docs/design/PRINT_WORKSPACE.md. Two of a needle left the shortest layer at 1.6 s, 5 mm/s made it 2.1 s, a post of 8 mm beside it 5.8 s; the profile wants 6 s.
- `ownSettings.test.ts`: even gloss for A1 and X2D with 0.2 and 0.4 mm, with Slower and Faster, for one part, for all but one; around walls on for figures only.
- In Chrome, `print-even.spec.ts`: the time is there before the choice, by keyboard, only the outside wall's speed changes in the file, the way back gives the same file; nothing cut off from 768 to 1440 px, with Verdana, 100 and 125 % letters, both themes; axe. `print-tab.spec.ts`: the page and the older window save the same file.
- **Cookie cutters, stamps and handles:** 30 files saved with the code before this change and after it (`check-cookie-set.ts --all`) have the same contents, byte for byte; only the time stamps in the archive differ.
- Not tested: how a print looks, silk or matt filament, the X2D and other nozzles in the slicer.
