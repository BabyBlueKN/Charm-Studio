## Changelog

### Removed print settings and room for rails (Jan 1, 2027)

- A setting removed from the print list stays off when the design comes back. If Edit changed that setting, Print uses the new value and names the choice it could not keep.
- New grid cuts save the maximum rail depth with the step. Split tries the rails when a join makes a piece near the plate limit wider or deeper, or when a change in assembly order could move a rail to or from that piece. A rail that already extends past the limit no longer blocks a sliver that leaves the footprint and order unchanged. Older steps without this size keep their original joins.

## Test results

### Print list and grid cuts (Jan 1, 2027)

- Before the fixes, walls and filling came back after removal. A joined piece reached 206.5 mm on a plate with 206 mm available. New steps lacked the saved rail depth.
- After the fixes, 133 tests passed in seven files with two workers. They covered changed settings in Edit, old and new steps, a rotated plate, a rail starting inside the joined width and a rail carried only by the neighbor.
- A temporary comparison against batch 64 (4734622e1) replayed older steps on 120 generated branched bars from 300 to 700 mm near the plate limit. All 120 results matched, including mesh arrays byte for byte, piece order, rail roots and joints. The comparison files were removed.
- Typecheck and ESLint on the changed files passed. No test limits changed. No full suite, browser run, physical print or independent review.

### Rail trials during joins (Jan 1, 2027)

- Three tests failed at `f98ae2d7a` and passed after the change. Six tips now take zero trials instead of six. A 200 mm piece with a 4.5 mm rail accepts a tip inside its footprint at a 202 mm limit. A roof that moves the rail to a 52 mm neighbor stays separate at 53 mm and joins at 57 mm.
- On a generated bar with a round base and 150 loose curls across the top (189,046 triangles), one timed grid cut in Node 26.15.1 took 118.62 seconds before and 3.81 seconds after. Other checks ran during part of the baseline. Both cuts joined all 150 curls. With no `railReachMm`, the same cut took 3.87 and 3.74 seconds respectively. All four outputs matched, including mesh bytes, part order, joints and rail roots.
- All 22 grid cut tests passed with one worker. ESLint passed on both changed TypeScript files. Typecheck passed with untracked benchmark files excluded. The regular typecheck flagged an array used as a three-coordinate tuple in the local benchmarks.
- The browser test that cuts two arms at once may take 300 seconds, before 180. Its share of the time of the other tests on the same machine was the same in batches 62 to 66 (0.20 to 0.21), while the machines differed by up to 1.7 times.
