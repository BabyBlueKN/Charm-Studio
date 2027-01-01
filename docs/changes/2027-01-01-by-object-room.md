## Changelog

### Fixed

- Plates printed one color after another: the room for the print head is now measured from what is really printed. A brim on "Automatic" and the support that Bambu Studio makes by itself count with the part they belong to. Before, two thin posts stood 63 mm apart on the A1, where the head needs 73, and 50 mm on the X2D, where it needs 60.
- The same for painted parts that are printed one after another, and for the ring round their purge piece.
- The height of an object counts with its last layer, and 0.1 mm stays free below the bar and the lid: a part of 24.99 mm came out 25.02 mm high, above the bar of the A1 at 25 mm.

## Test results

### Room between objects, sliced

- 45 plates sliced with Bambu Studio 02.09.02.65, not printed: the smallest gap between two objects is 74.4 mm on the A1 (more than 73 needed) and 61.4 mm on the X2D (60 needed). Where a tree of support may lean far out it is not known before how far, so the most that was measured counts, and the gap is then larger than needed.
