## Changelog

### Split keeps the pose made in Edit

Split checks every point before it treats a bend as a move, turn, or resize. If the new shape needs a fresh split, a warning appears first. Undo brings the cuts back.

## Test results

### Pose changes in Split

On a made-up 100 mm shape, the old comparison missed a 12.36 mm move and mistook a second move for a 24.015% increase in width. Both now count as new shapes. A 0.02 mm error at the last point also fails the 0.01 mm check on a 10,000 mm shape.

Chrome skipped the warning before the fix. Afterward, the warning appeared with both parts still present. Accepting opened one piece and Undo restored the two parts. Moving a part kept the cut without a warning. The browser tests used a local build served through Playwright because the test server was unreachable.

Median comparison time in milliseconds for 400,000 triangles and 200,002 points, with a fresh node each time, three warmups and 11 runs in Node 26.15.1. This excludes setup and opening Split.

| Change | Before | After |
| --- | ---: | ---: |
| Move | 27.64 | 0.04 |
| Turn | 30.05 | 0.05 |
| Resize | 23.83 | 14.48 |

The original points stay in memory while the link is open. Saved links keep a fingerprint. A link from before has none: it goes by the size once more, as it did then, and by every point from then on. It also keeps the mean place of 32 groups of points. With these a part that only got a new size is known after a reload, and keeps its picture. Any other change after a reload counts as a new shape.

As before, accepting a whole turn or resize after cutting opens an uncut copy and keeps the original split. The comparison also protects Undo, replacing parts in Edit, and deleting parts in Split. The worker checks connectivity and paint only. The color and print settings helpers do not decide whether a shape changed.

All 75 files in the state suite and the selected Split tests passed, with 767 tests passed and one skipped. Typecheck passed. Lint passed with 10 existing warnings elsewhere. The wider run of all Split tests was stopped. No test limits changed.
