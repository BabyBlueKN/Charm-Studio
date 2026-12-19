## Changelog

### A tab for handles, in any size
- Cookie Cutter, **Handles**, Sketch, 3D Editor: the new tab makes a plate of handles. Each row is a design, a size and a number; "Fill the plate" adds as many as still fit. A picture of the plate shows where they go. The rows are remembered.
- The handle and its hole can be any whole size from 12 to 30 mm. 15 mm is still the standard. The app says that only 15 mm has been printed.
- The stamp's settings and every start page choose the hole, the handle design from a list with pictures, and the size.
- Handles save as one file with print settings: PLA Tough+, 0.4 mm nozzle, fine layers for the part inside the stamp and normal ones above. A set's handles are in a file of their own in the ZIP.
- PLA Tough+ replaces plain PLA and PETG as the filament for cookie-cutter parts.
- Saving many equal parts is faster: an equal solid is meshed once and moved.

## Test results

### Handles tab, sizes and print settings · 16 December 2026
- Typecheck, lint and production build pass. Unit tests: 946 passed, 5 skipped.
- Full browser suite in Chrome: 181 passed, 6 skipped, 5 failed. Two tests expected the handle inside the shapes file and were updated; three were caused by a long-running development server and pass on a fresh one.
- Bambu Studio sliced every starting route for the A1 with Bambu PLA Tough+. A mixed plate of 22 handles (12, 15 and 30 mm, and flat 20 mm): 76.6 g, 3 h 33 min. A full plate of 169 standard handles: 268.6 g, 14 h 52 min. Layers: 0.2 mm first, 0.08 mm up to 2.12 mm, then 0.2 mm.
- A full plate saves in about 8 seconds (18.2 MB).
- 3MF check against Bambu Studio: 78 passed, the 6 known `filament_prime_volume` differences remain.
- Not printed: no size other than 15 mm, and no plate with these settings.
