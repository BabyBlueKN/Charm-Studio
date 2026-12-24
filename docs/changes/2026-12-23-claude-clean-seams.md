## Changelog

### 2026-12-23 - The last small faults along the seams of a split (CX-60, cleanup 13)

- **No wedge of the body's colour where a belly, the strip under a tail and the body meet.** The cut round a large area went along its edge in steps of 1 mm, and so passed a corner at up to 0.2 mm: that bit stayed on the body. The cut now goes exactly through each corner.
- **Clean colour along the seams of arms, legs, a shell or a belly.** The picture of a model is soft where two colours meet, and dark in a crease. That mix counted as neither side's colour and stayed as little wedges, and a wedge that was put right could take its colour from such a mix. It now takes the clean colour of its own side. Eyes and mouths are left as they were: with several colours, nothing tells blur from a detail.
- **The claws of a foot are of their own colour all over.** The strip that joins them showed the sole and a thin line of orange between the claws. The shape of the claws has not changed.
- **A saved part is a closed solid, also after it is laid down to print.** Turning a part rounds its points, and two very near each other could come to lie at one place, which left triangles without size and edges that four triangles share. These are taken out on saving. The parts of a cut along a line are closed the same way.
- **Pegs and magnets take only a real cut face for one,** no longer skin that was repainted, simplified or repaired (peg layout 7).
- **Splits kept before open exactly as they were,** with the way they were made: a cut without a cleanup number now keeps the number in `seams`, and `seams: true` stays the way of cleanup 12. A split made now is refused, with a plain reason, by a version from before.

## Test results

### 2026-12-23 - The last small faults along the seams (CX-60)

- New tests on made-up shapes, each failing the old way: the seam goes within 0.01 mm of both corners of a large seat (0.15 mm or more before); dark blur beside a seam goes, a black rim and a side with several colours stay; the claw of a foot shows no sole and no orange, at the same volume; a box with two points a few millionths of a millimetre apart is closed when it is laid down; skin with a number of its own is no cut face for pegs and magnets, and pegs of layout 6 stay where they were.
- `colourSeam.test.ts`, 400,000 triangles: the best of three of each side, taken in turn, against the same limit of 1.25 times.
- Two real figures (private), with and without "Get your model ready", in Chrome: 9 and 11 parts as before, "Nothing found" in the check before printing, and all 40 saved STL files closed, with no triangle without size. Volume of all parts together within 0.01 %. Every part has the same size within 0.2 mm, but for the belly and the strip under the tail of the first figure: they reach the corner now and are up to 0.31 and 0.37 mm longer.
- The splits of both figures from before, made again step by step with their old numbers: all 20 parts the same to the last bit.
- Time to cut, old and new in turn, three times each on a busy PC: 119 s and 104 s on average for the first figure, 242 s and 219 s for the second; single runs differ by more than that. The step that puts colours right takes 2 to 7 s longer over a whole split.
- NOT PRINTED. Lines of the other colour a few thousandths of a millimetre wide stay along the belly, as many as before. On the claws a few such slivers of the body, up to 0.03 mm wide, now show the colour of the body where they were nearly white.
