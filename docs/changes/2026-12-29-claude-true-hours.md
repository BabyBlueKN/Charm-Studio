## Changelog

### Print times that match the slicer on real figures

- The times on the Print page were up to a quarter too short for figures, most of all with variable layers. They now follow the bends of the real outline and of the filling, as the slicer's own clock does. On six figures, both printers, even and variable layers, they are 8 % off at most.
- **Variable layers say what they take before you switch them on**, such as "Variable: ≈ 1 h 50 min more, or ≈ 10 min more at “Faster”.", for all parts or for one. One press takes the place of the slider that costs least.
- A brim of your own now counts in time and filament.

## Test results

### Hours on real figures, 2026-12-29

- Where the time went (`tools/bambu/where-time.ts` follows the G-code move by move and comes to the slicer's own total within a few minutes): a figure's outline bends every half millimetre, so walls hardly reach their speed; a gyroid filling bends all the way; solid under slopes is laid in short pieces along the wall; on small layers the slicer stops slowing down at 20 mm/s; support is slower than was thought, and with variable layers it has layers of its own.
- Six figures of 20 to 38 parts by color, 24 files sliced with Bambu Studio's command line: before 17 % (even) and 22 to 24 % (variable) too short on the one that was looked at first, now between 8 % too short and 7 % too long.
- Twelve other files that had been sliced before, two of them nearly the same plate (support and no support, 1.8 to 12.8 h): eleven within 14 %, one on many thin ribs 19 % too long.
- 20 files of made-up shapes: 8 % at most (9 % before); weight 5 % (4 % before).
- Some of these files were used to find the numbers, so another figure may be further off. Nothing was printed for this; the slicer's own time is the measure.
- The estimate takes as long as before: 2.8 s for 1.4 million triangles, 4.6 s for 2.3 million.
- Unit tests: the clock along straight lines, corners, circles and waves; the words for variable layers and the one press. Browser: `print-how.spec.ts` with axe.
