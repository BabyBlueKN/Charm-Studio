## Changelog

### A part printed on its flat back has room for its first layer

The first layer of a part often comes out a little wider than drawn. When that layer is the flat back of a part that goes into another one, as a head into its hair, it can jam deep inside and hold the visible seam open. New splits now give the other part more room round the edge of such a flat back: 0.5 mm right beside it, less and less up to 6 mm away. The visible seam stays exactly as snug as before, and a thin wall gives only what it can spare.

It goes by how the parts lie when they are checked, saved or sent to Print, so nothing has to be chosen, and it is worked out anew when a part is turned. Splits made before keep their joints as they are.

All sizes are in `packages/defaults` (`splitter.jointRoom.plateMm`). NOT TESTED in print. That a wider first layer held a printed head out is the most likely cause, not a proven one.

## Test results

### Room round a face that is printed on the plate

A made-up head of 40 mm with a flat back, in hair, both from a cut without a gap and from one with 0.15 mm: with its first 0.3 mm widened by 0.3 mm it stops before it is home in the joint as it was, and goes all the way home in the new one. The rim is as wide as before, no skin goes, and both parts stay closed. Other tests: nothing changes where the part lies another way, where the edge on the plate is the seam itself, or in a split kept with an older number; a wall that is thin there keeps its thickness, and that is said; a hollow part is made that much thicker behind the joint.
