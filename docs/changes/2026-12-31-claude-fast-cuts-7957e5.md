## Changelog

### Taking off a part that leaves a place to fill takes less time

When a part is taken off, the place it sat on is made whole. What the rest gains there was worked out from three copies of the whole figure, which on a large figure was the slowest single step of such a cut. It is now worked out from the skin round that place alone (`packages/mesh/src/patch.ts`, `gained.ts`), and nothing else of the figure is touched by it. Where the app cannot show that the small piece of skin does, it tries once with more skin round it, and then uses the whole figure as before. Parts that leave nothing to fill take as long as before. Splits saved earlier come out exactly as they did; new ones are kept with cleanup 33.

## Test results

### What a rest gains, from the skin round it

`packages/mesh/test/patch.test.ts` holds a patch against the whole surface on made-up shapes: every triangle that stays has the same points bit for bit, the patch is closed and has the same box, inside and outside are the same in it (also in a hollow and in a ring), and there is none where a surface is open, the surfaces are the same or differ all over, or it would be most of them. The lump that a rest gains, and a clean split made with it, are the same as from the whole surfaces.

Five colored figures and a turtle, of several hundred thousand triangles each, were split with cleanup 33: 73 cuts. 5 of them fill a place and use the patch, 4 on one figure and 1 on another; a patch did in all 5. The other 68 fill none and run the same steps as before.

- Two figures (27 cuts, with all 4 of the one) were also split as a whole with the program before this change. Seams, connectors and the faults found at the end have the same numbers. The triangles are the same bit for bit, but for four round one corner of one seam, which moved by less than 0.000001 mm; the pegs keep their places to the same precision.
- The fifth was made both ways from the same start, with cleanup 31 and with 33: the same bit for bit.
- On the other two figures and the turtle no cut uses the patch; two early cuts of one of them were made with the program before, and are the same.

The computer was busy, so no times are given here.

Tried and left out: the cut itself from the skin round the cutter alone. It gives the same shape, but with the triangles in another order, and on one small part a later step then found no room for the connector. It would have saved little.
