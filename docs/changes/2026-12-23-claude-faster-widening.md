## Changelog

### 2026-12-23 - Pictures finish sooner after smoothing (W-64)

- **Detailed pictures are ready sooner.** The second size of a picture is made beside the first again. Since the smooth edges came in, its starting size was too far off for a picture like the jumpsuit, so that work was thrown away and done once more.
- **Widening thin lines takes less work** for the same outline: the raster is only as large as the lines need, and searches stay near the places that can have changed.

## Test results

### 2026-12-23 - Pictures finish sooner after smoothing (W-64)

- Processor time of widening once at 65 mm, before and after this change: goat picture 4.8 s to 3.4 s in one run and no difference (3.5 s) in another; goat SVG with 1 mm lines 9.4 s to between 5.9 and 6.8 s; jumpsuit 14.0 s to 11.2 s and 12.5 s to 10.4 s. Before the smooth edges they took 2.8, 3.2 and 10.8 s.
- Until a picture is finished, middle of three runs taken in turn on built versions (before the smooth edges, with them, now). Computer page: goat picture 3.9, 5.9 and 4.7 s; goat SVG 3.4, 7.0 and 5.2 s; jumpsuit 7.4, 15.0 and 10.7 s. Phone page, to the finished 3D parts: goat picture 4.7, 7.7 and 6.7 s, a new size 4.2, 7.3 and 6.2 s; jumpsuit 22.3, 24.4 and 16.9 s, a new size 16.7, 23.7 and 17.5 s.
- So pictures are still 1 to 3 s slower on the computer page than before the smooth edges. On a fully loaded PC the jumpsuit took 19 s there, over the 15 s target.
- The goat outlines are the same to the last digit. The jumpsuit is traced at a size 0.003 mm different: its edge moves by 0.009 mm on average and by 0.31 mm at most, only in added material, with 25 pieces as before and one thin place fewer.
- A new test holds how near the starting size of the second pass is.
