## Changelog

### 2026-12-29 - 3D Splitter - A wide open mouth comes off to the front

- **The inside of a wide open mouth is a part with a seat of its own**, put in from the front, before the face is cut. It is a pocket with walls all round, and so it was taken for something that cannot come out: it was cut last, out of the face, and could be held there. Now it comes out through its opening, and what lies behind the lips stays on the face, where it is not seen from in front.
- **A lip in the colour of the mouth with a hollow behind it comes along with it as one piece.** The hollow behind the lip is filled, where it is not seen from in front, so that the lip does not come loose. The list of parts says so in one line. All that is seen of the lip comes along, with 0.2 mm round its edge.
- Where that hollow cannot be filled, the lip stays on the face, and **the list says how much of the mouth stayed there in its colour**, from 5 % of what is seen of it.
- Where the check before printing finds a wall of such a part thinner than one line of the nozzle (0.4 mm), the walls along its edge are made that thick, inward, so that they print and nothing of the red is lost, and they end as evenly as the edge itself. Where it finds none, the part stays as it is. What is told of its hole now counts the room at its end. The check after the cut lets such a wall cover the mouth's own skin, and still tells of any skin of the face under it.
- Splits kept before are made again as they were (cleanup 29; 26 to 28 are used by other changes under way).

## Test results

### 2026-12-29 - open mouth

- **Unit tests**: a made-up head with an open mouth 14 and 20 mm deep that rises behind the upper lip. Before, no way out was found; now it comes straight out with nothing in its way, both parts closed and in one piece, and at least 85% of what is seen of it from in front comes along. The check before printing finds no wall thinner than 0.4 mm on them. The same with a lower lip that stands free in front of a hollow: before, no cut; now lip and mouth are one closed piece, and seen along its way out the skin lies where it lay, but for the seam. A stepped rim leaves teeth of up to 0.1 mm2 there. With the fill turned off the lip stays on the face, and its share is told. A nose that stands out is not taken for a pocket. In the app's worker the same head gets a seat with cleanup 29, and is as before with 28.
- The check after the cut, on a flat sheet: 4 mm2 under a wall of the chosen part count as covered where they are its own skin, and as gone where they are skin of the rest.
- How such a mouth fits and looks: NOT TESTED in print.
- With the check after the cut (batch 14): a thicker wall lies over some of the mouth's own skin. Its faces now have the colour of that skin, and what it covers is not counted as gone: on the made-up mouth the seam is 0.15 mm off at most, as without the wall (0.59 before, by a line that was not the seam). Hollows of 1, 1.8 and 3 mm behind the rim, and one through to the front, are bridged: one sound piece each, nothing too thin.
