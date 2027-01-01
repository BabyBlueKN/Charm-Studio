## Changelog

### 2026-12-31 · Split connectors (CX-PEG-17)

Holes keep their width when a peg changes direction. A taper gets smaller to stay clear of a hollow. A second cut checks a locked magnet pocket from its opening. If a saved pair has lost its match, neither pocket is cut. Loose pegs leave room for the wall around the wider opening. A round pin gets a turn check against the whole neighboring part. The assembly sheet and print file count the same spares.

A second cut names the piece left without a connector and counts magnet pairs. A loop can follow the edge past a single hidden dot. A failed preview keeps the number of pegs chosen by hand. If a smaller model leaves too little wall, the app tries moving both magnet pockets inward together.

## Test results

### 2026-12-31 · Ten connector regressions

The first six cases failed on f62448bfa. The round holes measured 1.20 instead of 2.00 mm and the square hole measured 2.58 instead of 4.30 mm. A probe found no wall under the blind hole. A cut 0.6 mm from a magnet missed the lock. An 8 mm block had less than 1 mm beside the opening. A lip blocked a pin reported free. Putting the manual peg first hid the spare.

Compared with f62448bfa, a robot split automatically into six parts with five pegs. The joint records, vertices and triangle indices matched exactly for that split and for layout 16 examples with square pegs, round pins, filament and a taper. The regression test keeps their combined SHA-256 digest. Layout 16 stays current.

The four review cases also failed before their fixes. The tests cover one empty child beside a magnetic joint, a single dot and a 1.5 mm hidden stretch, three manual pegs after a second cut, and two pairs of 5 mm magnets after resizing a block from 40 to 36 mm. A 5 mm peg at the resized center would leave only 0.94 mm of wall. A 4 mm peg keeps the center and leaves more than 1.2 mm.

Both magnet pairs reopened exactly as placed. Two final Vitest runs passed 233 tests in 64.46 seconds and 178 in 90.09 seconds. They cover 353 distinct tests in 17 files because both runs include the 58 model tests. A separate filtered run passed all 11 selected model tests after adding the missing preview cancellation method to the test worker. Typecheck passed. Lint passed with 10 existing warnings. Self-review only. Claude review is pending.

The turn check samples 0.1 degree in each direction. It does not measure the full range of motion. No slicing or physical print was tested.

Rechecked items 7–10. All 391 tests in 20 split and mesh files passed in 101.42 seconds, including saved joint replay. Typecheck passed. Lint passed with 10 existing warnings.
