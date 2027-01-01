## Changelog

### Fixed
- Print: a joined foot holds a part with a rounded edge too, such as a column on its side. It kept clear of the curve just above the plate all round, so it was a ring of its own that touched the part nowhere. Where it would touch less than half of the edge it is now joined under the curve as well, and has to be cut off there. Only the edge that can be reached from outside counts, so a name pressed into the bottom stays free.
- Position for me: a part that was turned onto its side because it would fall over upright no longer says that it needs our support upright, and "It is top-heavy" goes once it has a joined foot.
- Print several files: the line about settings that are not used says how to print with them: open the file by itself.

## Test results

### The joined foot of a part that lies on a round side
- 2026-12-31, claude/joined-foot: a fluted column on its side on an A1 plate, sliced before and after. Before, there was 0.4 mm of air on all sides between the foot and the two ridges the column stands on. Now both layers are one closed sheet. A test with a round column fails without the change. The same test shows that the foot still keeps clear of something else beside the column.
- A made-up block with five closed grooves in its bottom: all five stay free, and the foot touches the block all round. This test fails without that rule.
- Nine print files that this should not touch are the same byte for byte.
- Sliced, not printed. How well the foot comes off under a curve is not known.
