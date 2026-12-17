## Changelog

### Print several designs together (W-60)

- My designs has "Print several together": choose designs, and they open as one new design. The chosen designs do not change.
- Stamps and cutters are on plates of their own. Buttons over the 3D view show the stamps or the cutters, and the parts lists follow. "All together" goes back to shared plates; a design with several cutters can be taken apart the same way.
- "Save for printing" then saves two 3MF files, one with the stamps and one with the cutters; handles get a third with their print settings. Each can be saved again by itself. STL and STEP are also two files. The stamp and cutter files hold shapes only, as before.
- The cookie shows beside the pointer when it rests on a stamp or cutter, not on the plate. Settings has the same choice for every design.
- Project schema 17: `printing.apart`. Older files open unchanged.
- Up to 24 designs can be opened together.

## Test results

### Print several designs together (2026-12-16, Windows, Chrome)

- `tools/bambu/start-routes.ts --only together`: ten designs (goat, jumpsuit, two each of bunny, heart, star and circle) opened together in 4.1 s in the session that had just made them. Both files were opened and sliced by the installed Bambu Studio for an A1 with a 0.4 mm nozzle and PLA Tough+: 10 stamps, 76.4 g on one plate; 10 cutters, 81.8 g on two plates. The only warning was about timelapse. Nothing was printed.
- Opening a saved design again builds all its parts at once, with a limit of 60 s. With nothing built before, goat and jumpsuit sets took 15.7 s (10 designs), 23.9 s (20) and 42.1 s (30) on this computer; a slower computer takes longer, so 24 is the most.
- An independent review of the code found twelve points; eleven were fixed and the last one led to the limit of 24. New tests cover stopping and starting again, parts that were hidden, locked parts, joined parts and a nozzle chosen on another printer.
