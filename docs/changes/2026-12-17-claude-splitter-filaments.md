## Changelog

### 3D Splitter: which filaments a model needs

- “Colours and filaments” finds the few colours of a model, taking light and shade of one colour as one, and shows beside each the spool that comes nearest, how close it is, and on which parts the colour is.
- “My filaments” is a list of the spools you own, picked from the same filaments as for cutters and kept in this browser. Each colour then says “You have” or “Missing”, and there is a buying list to copy.
- You can ask for plain, matte or silk filament, set how many colours there may be, and turn off a colour that is not needed, such as thin painted lines.

## Test results

### Colours and filaments (2026-12-17, Windows, Chrome)

- `match.test.ts`: the colour difference agrees with five published examples of CIEDE2000 to four places; support material and spools of several colours are never suggested. `palette.test.ts`: shares, light and shade, fewer colours, shares of a part. `spools.test.ts`: kept list, at hand or to buy, finish.
- `model-split.spec.ts`: two new tests (light 1440 px, dark 1024 px): nothing at hand, one spool added, buying list copied, a colour turned off, kept after a reload, taken away again.
- Six private figures: 6 to 12 colours each in 0.2 to 0.4 s; the nearest plain Bambu Lab PLA is close (10 or less) for nearly all large areas, but not for a strong lilac and a strong pink (10.4 each).
- Not done: no printed piece was compared with its colour on the screen, and whether a colour is in stock is not looked up.
