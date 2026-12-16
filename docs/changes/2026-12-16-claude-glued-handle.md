## Changelog

### The handle is glued in (Handle V7.1)

- New cookie sets have a slightly tighter place for the handle: the fit that won the owner's print test. The handle is glued in.
- Each handle belongs to one stamp, because it is glued.
- The app says to glue the handle in: where you make a set, in the handle's properties, in the check and after saving.
- New sets no longer come with a handle, because a plate of handles prints quicker. Switch one on for a set if you want it.
- New: Create, then Handles makes up to 60 handles at once, as a design of their own.
- New: the hole for the handle can be switched off. The back of the stamp is then flat and can be thinner.
- New: a flat handle for those stamps. It looks the same, is glued onto the back and stands just as high. It has not been printed yet.
- Saved sets keep the handle they were made with. To give one the new fit, switch its twist lock off and on.
- Fixed: switching the cutter or handle of a saved set off and on no longer changes the set to a newer kind of handle.

## Test results

### Handle V7.1, 2026-12-16

- CAD (`wedge_check.py`, `WEDGE=v7.1`): valid solids, recess Ø15.00 × 2.50, 1.50 web, the handle drops in with no overlap. The recess is the same solid as the test receiver number 3 (no volume in either difference).
- Kernel: a V7.1 stamp matches the CAD volume (4493.23 mm³ for the 35 mm block); V7, V6.1 and V6.0 are unchanged.
- Flat handle V7.1F (`compile_flat.py`): one valid solid, Ø15.00 base, 15.10 high, the same solid as V7 above the stamp face. The kernel builds 1038.45 mm³, as in CAD. On a 2 mm backing with no recess nothing is cut out of the stamp.
- Unit tests: 916 passed, 5 skipped. Browser tests: the full run found only outdated expectations (sets now start with two parts); the corrected files pass on re-run.
- Exported files: 97 of 97 geometry cases pass in the independent reader. Bambu Studio loads and slices every export case and every start page, including a flat stamp with its handle and plates of 12 handles of each kind.
- Not passing on this computer, and not caused by this change: the printer catalogue comparison and one kept setting (`filament_prime_volume`), because the installed Bambu Studio has other profiles (02.09.00.74) than the catalogue was made from.
- Not done: no flat handle and no full set has been printed.
