## Changelog

### Splitter: the seam of a whole part taken off by hand is made even once more after the cut

- When a whole part such as a head of hair is taken off by hand, the seam of both parts is now made even at the very end of the cut. The cutter is a mesh some tenths of a millimetre wide and leaves teeth of that size where it meets the skin; each point of the seam now goes sideways onto an even line, by 0.35 mm at most, and the skin and cut face beside it go along. The parts keep their triangles, stay closed and as large, and their skin stays on the skin. A corner of the seam stays a corner, and the edge of a cut made before stays as it is.
- Only for a whole part chosen by hand. All other cuts and saved designs come out as before.
- A way of taking a part off that was refused because too much skin would be missing is now tried once more with loose pieces going along. How much skin may be missing follows the size of the model: 40 mm2 on a figure 150 mm tall, four times as much on one twice as tall.
- Built, measured and left switched off, each behind a size that no cut is given: finer rules for the cut under the hair (the head's side of the seam came out smoother, but thin locks of hair stayed on the head), and laying the even line on the skin by a curtain hung from it (the line itself came out cleaner, the parts cut along it did not).

## Test results

### 2026-12-28 and 29, rough seams of the whole-hair cut

- Start, six private figures at 150 mm, hair / body: the seam that shows is 1.09 to 1.30 times as long as its own smoothed line, and 1 to 18 mm of each seam has teeth over 0.1 mm sideways. The chosen line itself has next to none sideways (0 to 4 mm); its teeth of up to 0.42 mm are in depth, where it runs over strands of hair.
- Where the teeth are: on one figure 9 of 11 mm of them lie where the seam is more than 0.35 mm away from the chosen line, under thin locks, behind the ears and at the temples. Where the cut follows the line it is even already.
- Seam made even after the cut, on the six start cuts: the seam that shows is 1.06 to 1.19 (hair) and 1.10 to 1.26 (body) times its smoothed line, before 1.09 to 1.27 and 1.12 to 1.30; teeth over 0.1 mm sideways on 0 to 12 mm (hair) and 0 to 17 mm (body), before 1 to 16 and 2 to 18. No figure is worse in either. The largest tooth stays at 0.3 to 0.44 mm: those sit where the cut leaves the line. Both parts stay closed solids, change by less than 1 mm3, and lie in each other by 0.05 to 0.15 mm3 (before 0.02 to 0.09). Skin that shows on neither part stays within 0.5 mm2.
- Curtain, with and without on the same code: the edge of the choice runs back beside itself on 2 to 13 mm instead of 16 to 49 mm, but of the six cuts three are worse in what shows (a slab of hair 0.2 mm thin left on a head, 21 instead of 4 mm2 of skin on neither part, a body seam 1.28 instead of 1.20) and two are nearer to the cut made by hand. Off.
- Finer rules under the hair, one figure through the app's own path: body seam that shows 67 instead of 75 mm with half the teeth sideways; hair skin that shows on the head 18 instead of 12 mm2, within 0.2 mm of the cut made by hand 67 instead of 94 %, one and a half times the time; on a second figure a lock of 27 mm2 stays on the head. Off.
- Tests: on a made-up slab the teeth of a seam go from 0.12 mm to under 0.03 mm, the slab stays closed and as large, its skin stays on the skin, nothing further than 1 mm from the seam moves, no point moves further than allowed, no triangle is turned over, an even seam and the toothed face of an earlier cut stay as they are. A way refused for missing skin is tried again with loose pieces; the allowed loss grows with the square of the model's size.
- Not tested: nothing was sliced or printed. Not proven in print.
