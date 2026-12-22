## Changelog

### 22 December 2026 — Lock study: swing latch turned down, slide lock optimised (proposal)

- The owner turned down the swing latch; note 33 and test sheet 28 are kept as a record and plate 28 is not to be printed.
- Plate 29, plate 27's slide optimised: the spring presses only at the two clicks, the cap is 0.7 mm lower, the housing 0.8 mm shorter, and glue has wells ([note 34](../research/universal-locking-mechanism/34-SLIDE_OPTIMISED.md)). The standard, the program and its defaults are unchanged.

## Test results

### 22 December 2026 — Slide lock plate 29, calculated and sliced, not printed

- CAD on a straight rim: all checks pass (`cad/slide8_check.py`, `data/slide8.json`): no overlap through the whole travel except at the clicks, solid stops at both ends, the button is held in.
- Sliced for the A1 in PLA Tough+ without warnings: 25 minutes, 4.25 g predicted. **Not printed: no click, fit or strength is proven.** Not checked on curved cutters.
- The program's tests were not run for this change: no program file changed.
