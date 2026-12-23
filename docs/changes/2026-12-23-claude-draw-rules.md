## Changelog

### 2026-12-23 Rules offered in plain words, and drawing by keyboard and with fingers (W-63, slices 5 and 7)

- Choose two or more lines, circles or corners and a small bar beside them offers up to three rules that fit: Same length, Side by side, Square corner, Level, Same middle, Mirror image and others. It never offers one that is so already or that would clash. With one thing chosen the new **+** in its field chooses the other one, so Shift is not needed.
- A rule that holds shows a small sign on its lines while they are chosen or pointed at. Click the sign and the rule is gone.
- A rule or size that cannot be changes nothing. The page says what is in the way, now also when that is a rule, and one button lets go of it.
- "Same direction" is now called **Side by side**.
- Everything on the drawing page works without a mouse. The arrow keys move a cross, with Shift in big steps, and Enter puts down a corner or chooses what is there. With something chosen the arrow keys move it. Next goes from line to line and corner to corner, and a number is the length, the roundness or the bend. The letters for the tools are listed under the keyboard shortcuts and can be changed.
- What happened is told to a screen reader in short sentences.
- With one finger you draw and drag; two fingers slide and zoom. Corners, lines and handles are taken from up to 20 px away and look as before.
- Fields, signs and buttons on the drawing are as wide as their words in any font.
- No change to the saved file or to a manufacturing value. The phone layout is as it was.

## Test results

### 2026-12-23 W-63 slices 5 and 7 (branch `claude/draw-rules`)

Windows, Chrome. Self-review only.

- Unit, `suggest.test.ts`: what is offered for each choice, never more than three, never one that is so already or clashes, and what taking a rule away leaves.
- Unit, `curves.test.ts`: a line bent by a number goes that far to the right side and says the same number back; 0 is the straight line again.
- Unit, `drawing.test.ts`, `shortcutRegistry.test.ts`: an arrow key held down is one step of undo; the keys of the drawing page are its own.
- Browser, `draw-rules.spec.ts`: same length with two choices and one button, away again by its sign, the + instead of Shift, a clash with its way out, two eyes made the same.
- Browser, `draw-keys.spec.ts`: a box with typed sizes, a bent side and a round corner to the finished cutter and stamp without a mouse; line, move, rule, sign, bend, delete and the list by keyboard at 1024 x 640 in a wide font, in both themes with the accessibility check; changed keys. Simulated touches: taps, a stroke, dragging a line and a corner from 16 to 18 px away, bending, two fingers after one had begun.

NOT TESTED: a real tablet or touch screen (touches were simulated in Chrome), its on-screen keyboard, a real screen reader, other browsers, a print, real beginners.
