## Changelog

### A part printed on its flat back has room for its first layer

The first layer of a part often comes out a little wider than drawn. When that layer is the flat back of a part that goes into another one, as a head into its hair, it can jam deep inside and hold the visible seam open. New splits now set the first layer of such a part back by 0.3 mm where nobody sees it, and it is back at its full size 0.6 mm above the plate. The other part and the visible seam stay exactly as they were.

It goes by how the parts lie when they are checked, saved or sent to Print, so nothing has to be chosen, and it is worked out anew when a part is turned. A small face that would lose more than a quarter of what it stands on is left alone. Splits made before keep their joints as they are.

All sizes are in `packages/defaults` (`splitter.jointRoom.firstLayer`). NOT TESTED in print. That a wider first layer held a printed head out is the most likely cause, not a proven one.

### The Print page no longer waits for ever

The Print page could stay on “Working on the plates…” when something else, such as the check of the parts, ended its work on the room behind the seams halfway. It now starts that again by itself, for as long as the page waits for it.

## Test results

### The first layer of a part printed on a hidden face

A made-up head of 40 mm with a flat back, in hair, both from a cut without a gap and from one with 0.15 mm: with its first 0.3 mm widened by 0.3 mm it stops before it is home, and with that layer set back it goes all the way home. The part stands as high as before on more than 90 % of its face, its skin and everything higher up is unchanged, and it stays closed. Other tests: nothing changes where the part lies another way, stands on a peg or on a support of our own, where the edge on the plate is seen, where too little would be left to stand on, or in a split kept with an older number; holes in that face stay as they are.

On five heads of figures cut by hand, with the same wider layer, what overlaps the hair when the head is home went from 0.65, 0.19, 0.12, 0.61 and 0.59 mm³ to 0.24, 0.06, 0.11, 0.30 and 0.11 mm³. So it helps, and does not take all of it away: nearly all of the rest lies within 0.35 mm of the skin that is seen, where the edge on the plate is the visible seam itself. One of the five hardly changed.

### The room behind the seams, ended halfway

By the app's own code: ended twice while it was being made, the parts still come, with their room; without the change nothing comes. When nobody waits any more it ends and does not begin again.
