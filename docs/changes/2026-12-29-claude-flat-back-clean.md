## Changelog

### Cleanup 28 fits a flatter back and gives requested loose pegs priority

The pull cut fits a single plane by adjusting both slopes against the high points of the seam. The new taper rises seven units per unit of run and the plane may lean up to 52 degrees. The fit penalizes deep wall stops. Smoothing stays between the original sheet and the wall and taper limits, leaving the seam and narrow tongues fixed. The full wall target remains 2 mm, with the existing wedge at the seam.

Explicit loose pegs on these joints use the pull direction when clear. They are tried before unpegged seats can put neighbours on the wrong side of the assembly check. A leaning plane can now supply hole centres even beyond the old 37 degree search limit. The solid fit and assembly checks still apply. Saved cuts through cleanup 27 retain their previous geometry and peg order.

## Test results

### Cleanup 28 geometry and connector regressions

Synthetic cases cover a ball with a wavy seam, ear and thin neck, two passive seats around a joint, and holes along a pull at 45 degrees to the plane normal. Full assembly replay, independent review and physical validation remain open.
