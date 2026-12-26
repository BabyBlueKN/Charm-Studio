## Changelog

### Split it for me keeps a sleeve opening with its sleeve

Cleanup 18 looks for closed boundaries where bare arms meet fabric on multicolour figures. A contrasting band with fabric above it stays with the sleeve and keeps its colour. When skin paint extends over a raised band, the planner looks for a narrower recessed edge below the puff. It leaves a margin where matching fabric interrupts the rim.

Separate arms get side names and are offered together. Two openings on one continuous patch of skin give one part called Arms, also when only one of the openings was found and the part reaches to both sides. The planner skips the fold shortcut between recognised arms. The arms come off before the sleeves when that leaves the rest connected. Single-body-colour figures retain their limb rules. Earlier recipes keep their stored selections and cleanup numbers.

The cut of an eye or a mouth could leave specks of a few tenths of a millimetre beside it, each counted as a part. New splits leave them out. Nothing longer than 0.9 mm is left out there, so a small dot stays a part.

## Test results

### Cuff geometry, arm names and saved plans

The initial regression failed on a generated round arm with a plain sleeve. The underside of the contrasting ring belonged to part 5 and the sleeve to part 3. They now share one part. Tests also cover matching trim, paint over the underside, a second crease below a puff, cleanup 17, separate and joined hands, a bracelet, bare shoulder, central collar and glove.

Typecheck passed. Lint passed with ten existing warnings. The broader mesh and splitter run passed 126 tests in 13 files. After adjusting cut order, 90 tests in eight overlapping files passed. On six local comparisons the number of selected parts stayed constant. Five retained identical selections and five identical rendered views each. In the changed plan only the arms and two sleeves changed selection. The joined hands came off together and both sleeves kept their rings. The three targeted cuts succeeded. Close-ups showed the pockets inside the rims, with slight faceting still visible. This was a visual self-check of the targeted cuts, without a full assembly or clearance test.

Recognition assumes an upright figure with a separate area of the same skin colour above the arm. Raised arms, hidden openings and ambiguous paint can defeat it. NOT TESTED in print.

### Review of the change

The lead read the change, looked at the plans of all six local figures and ran two more versions of the one it was made for. One of them named both joined arms "Left arm", as only one opening was found; a test that failed on it passes now.

### All checks

Typecheck, lint and build passed. 3,876 unit tests and 59 browser tests (clean split, model split, memory) passed. One local figure was cut completely: the cuffs stayed with the sleeves, the joined arms came off as one part with two pegs. The seven specks that cut left beside the eyes led to the rule above; the figure was not cut again with it. NOT TESTED in print.
