## Changelog

### 2026-12-23 - Pictures finish sooner after smoothing (W-64)

- **Detailed pictures are ready sooner.** The second size of a picture is made beside the first again. Since the smooth edges came in, its starting size was too far off for a picture like the jumpsuit, so that work was thrown away and done once more.
- **Widening thin lines takes less work** for the same outline: the raster is only as large as the lines need, and searches stay near the places that can have changed.
- **A tap on a point of a picture picks it**, also when the tap is a hair beside it. On a point that showed no handle nothing happened then.

## Test results

### 2026-12-23 - Pictures finish sooner after smoothing (W-64)

- Processor time of widening once at 65 mm, before and after this change: goat picture 4.8 s to 3.4 s in one run and no difference (3.5 s) in another; goat SVG with 1 mm lines 9.4 s to between 5.9 and 6.8 s; jumpsuit 14.0 s to 11.2 s and 12.5 s to 10.4 s. Before the smooth edges they took 2.8, 3.2 and 10.8 s.
- Until a picture is finished on the computer page, on a fully loaded PC, middle of three runs taken in turn (before the smooth edges, with them, now): goat picture 5.7, 9.2 and 8.5 s; goat SVG 6.8, 11.0 and 11.8 s; jumpsuit 12.3, 26.4 and 19.2 s. The jumpsuit is still over the 15 s target on a busy PC.
- On the phone page, slower of two runs: goat picture 9.3, 12.1 and 11.4 s, a new size 6.8, 11.6 and 11.5 s; jumpsuit 56.7, 38.3 and 22.0 s, a new size 57.4, 34.4 and 26.3 s.
- The goat outlines are the same to the last digit. The jumpsuit is traced at a size 0.003 mm different: its edge moves by 0.009 mm on average and by 0.31 mm at most, only in added material, with 25 pieces as before and one thin place fewer.
- A new test holds how near the starting size of the second pass is.
