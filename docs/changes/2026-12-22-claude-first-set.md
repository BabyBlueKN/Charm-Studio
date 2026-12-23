## Changelog

### 2026-12-22 - The way to a first cookie set, walked as a beginner (C4)

The whole way from an empty app to a saved file was walked in Chrome through the real screens, at 1440 × 900 and 1024 × 700: a picture, ready-made cookies, two designs together, a second filament, parts apart and handles only. Every saved file was sliced. There is now a page for the first print: [Your first cookie set](docs/guides/FIRST_COOKIE_SET.md).

Fixed on the way:

- **The Handles page could be covered** by the properties of the part that was chosen, straight after making a cookie. The button to make the handles could not be pressed.
- **A PETG cutter keeps the 8 mm³/s of R23.5 section 4.1.** The recipe reached 11.5 mm³/s with Bambu PETG HF. The limit goes with the recipe: Fine detail, A1, 0.4 mm nozzle, 17 mm cutter. Other filaments and other print settings keep the limit of the filament.
- **A stamp and a cutter with a filament each on one plate** make the printer change filament at every layer of the stamp. The save page says so and has the button "Put them on separate plates".
- **The app no longer says to try a handle in its stamp first.** Handle V7.1 must not be turned in dry, because the first turn can make the fit looser. The steps after saving and the note at the handle now say that, and to push it in with the grip slanted.
- **The save page names the printer, nozzle, plate and filament** the file is made for, and the first step after saving asks to compare them with the real printer. Before, it only said "Make sure they match".
- **The filament list for the weight** says that it changes the weight only, what the file is made for, and where to choose another filament.
- **The Check step and the status bar count lines that are too thin to print.** They said "No problems found" beside a panel with "17 pieces of the picture have lines too thin to print". When such lines have no room to grow, the panel says so and no longer offers "Make thicker", and it shows that it is working.
- **The note "Some lines are very close together" no longer comes for sharp corners**, such as the top of a heart. 18 of the 92 ready-made cookies have it at 65 mm, before 66.
- **The steps after saving say to leave the print settings in Bambu Studio as they are.** Each part brings its own fine layers, so the general name there is "0.24mm Draft", also for Fine detail.
- Handles alone say that nobody has printed them with these settings. The message after choosing a printer names the nozzle. The printer page says that the file is made for that printer and nozzle, not only that the parts are checked against it.
- For printers with two nozzles, the save page says in plain words that every part prints with one nozzle size.

`tools/bambu/check-cookie-set.ts` now fails above 8 mm³/s for a PETG cutter, and has two more cases: stamp and cutter apart with two materials and with two colours.

## Test results

### 2026-12-22 - Rehearsal of a first cookie set, Windows, Chrome, Bambu Studio 02.09.02.65

Slicing only. Nothing was printed, and no fit, edge or print quality follows from this.

Files saved through the screens, for an A1 with a 0.4 mm nozzle, Textured PEI Plate, Fine detail, Bambu PLA Tough+ where nothing else is said, cookies of 65 mm. Time is Bambu Studio's total time.

| File | Time | Filament |
|---|---|---|
| Goat (picture): stamp, cutter, handle | 98 min | 27.25 g |
| Goat: stamp, cutter | 83 min | 25.66 g |
| Jumpsuit (picture): stamp, cutter, handle | 91 min | 23.87 g |
| Bunny (ready-made): stamp, cutter, handle | 81 min | 23.13 g |
| Bunny: stamp, cutter | 66 min | 21.54 g |
| Snowman (ready-made): stamp, cutter | 58 min | 18.61 g |
| Bunny apart: stamp in PLA Tough+ | 32 min | 11.85 g |
| Bunny apart: cutter in PETG HF | 41 min | 9.90 g |
| 1 handle | 22 min | 1.65 g |
| 10 handles | 64 min | 15.96 g |
| Goat: stamp, cutter, with the 0.2 mm nozzle a new design starts with | **303 min** | 25.84 g |
| Bunny: stamp, cutter, the same | **240 min** | 21.72 g |

The result files of Bambu Studio hold no error and no warning for any of them. Each is one plate, with the filament, plate and nozzle that were chosen.

| Read back from the G-code | Result |
|---|---|
| Cutters with a 0.4 mm nozzle | 91 layers up to 17.00 mm with the layer heights and speeds of section 4.1; the first layer and the acceleration as settled in the change of the cutter recipe |
| Gap filling in the cutters, which the recipe does not name | none, but 5.6 mm of 85 m in the jumpsuit |
| Picture on the stamp (goat, jumpsuit, Bunny with 0.4 and 0.2 mm) | mirrored once: the G-code covers the mirrored picture by 81 to 86 %, the one that is not mirrored by 11 to 67 % (the goat and the jumpsuit are nearly the same on both sides) |
| Words on the stamp | mirrored, looked at in the G-code |
| Hole for the handle | open up to 2.50 mm, closed all over from the next layer to 4.00 mm; layers end at 2.50, 4.00 and 7.00 mm |

| Bunny set with a second filament (`check-cookie-set.ts`) | Together | Apart |
|---|---|---|
| Cutter in PETG HF | 191 min, 44.08 g, 44 filament changes | 47 + 41 min, 23.14 g, none |
| Cutter in a second colour | 171 min, 40.02 g, 44 filament changes | 47 + 40 min, 22.99 g, none |

- PETG HF cutters stay at 7.5 mm³/s: 11.5 before in the words set (45 to 46 min), 10.6 before in the Bunny set (178 to 191 min). The check fails without the limit.
- The faster search for close lines gives the same answer as the one before in 576 cases: the 92 ready-made cookies and 4 pictures at 30, 65 and 100 mm, before and after their lines were made thicker.
- Lines too thin to print after the import: 1 of the 92 ready-made cookies at 65 mm (ice cream), 15 of 25 pieces of the jumpsuit, none of the goat.
- Typecheck and lint of the changed files pass. Unit tests of the web app and the changed packages: 1,138 pass, 6 skipped as before. After the last change the tests in `apps/web/src/state` ran again: 285 pass.
- Browser tests in Chrome that save files or use the changed pages: all pass, 1 skipped (pictures for the eye). 62 of them ran after the last change, the rest just before it.
- Not run: the whole unit and browser suites, printing, the window of Bambu Studio, and the stamp for two nozzles, which cannot be sliced for two nozzles on this computer.
