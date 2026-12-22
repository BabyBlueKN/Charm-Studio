## Changelog

### A lock between the stamp and its cutter
- A switch in the stamp's settings adds the lock from the standard: two grooves in the back of the stamp, and two ears with holes on the cutter. It is off in a new set, because no lock has been printed yet.
- Without the lock the cutter has no holes. A second switch keeps them, for a cutter that is also used with a stamp that has the lock.
- The Handles tab has a second page, **Locks**: the loose parts for a number of stamps, or as many as fit on the plate.
- A stamp too thin for the lock is made thick enough. Where the lock does not fit, the app says why. It also refuses the lock where it could not work: in a cutter shared with another cookie, in a very low cutter, and in a mirrored set.
- Undo (Ctrl+Z) now also works right after a switch or slider was used.

## Test results

### Lock between stamp and cutter · 16 December 2026
- Typecheck, lint and production build pass. Unit tests: 1,002 passed, 5 skipped.
- Full browser suite in Chrome: 186 passed, 6 skipped, 3 failed on one sentence that broke the plain-words check. The sentence was corrected and all three pass.
- Independent geometry review: with a stamp and its own cutter every lock measured in line (14.35 mm from pivot to groove end, 0 off axis). Of 960 shape, size and handle cases, 831 built closed solids and 129 were refused with a reason. It found six faults, two of them serious (a cutter shared by several stamps, and V6.1 stamps). All six are fixed, each with a test.
- Bambu Studio sliced a bunny set with the lock (stamp 7.6 g, cutter 8.6 g) and the parts for one stamp (10 parts, 2.1 g). This was before the review's fixes.
- Nothing has been printed. The clip cannot pass rigidly over its shoulder, so whether the lock works is not known.
