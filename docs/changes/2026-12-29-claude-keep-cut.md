## Changelog

### 2026-12-29 - A cut that is stopped keeps its finished parts

Stop no longer throws away what "Split it for me" has cut. The finished parts stay, and one button cuts the others later. The same goes when the memory runs out in the middle. A part that could not be cut is listed with the reason: its name shows where it still is, Fix puts just that part right, and the cross leaves it on the figure. Undo takes all of it back, as before.

## Test results

### 2026-12-29 - A cut that is stopped keeps its finished parts

- `keepCut.test.ts`, 4 tests with the app's own code and its worker: a part that cannot be cut, put right and cut alone while the others stay the same to the last corner; a part left on the figure; the memory running out and the library breaking in the middle, with what is stored; more parts than allowed.
- `recut.test.ts`: stopped and then finished, every part is the same to the last corner as without Stop, with the same paint. Stopped, failed or closed at five moments of a cut, only finished parts stay and Undo brings back the model as it was.
- Not tested in print.
