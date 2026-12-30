## Changelog

### 2026-12-29 Large models: the first click on a part answers sooner

- A large model was seen after a few seconds and turned smoothly, but the first click with Click a part waited a long time while the model was looked over. On a model of 600,000 triangles that now takes about 15 s instead of 21, on one of 1.5 million about 33 s instead of 40. Models of 200,000 triangles answer as before, in about 6 s.
- Nothing else changes: what a click takes, the colors, the names of the parts and the faults found are the same as before.
- For developers: `SmallestCut` pushes the flow by heights on large nets with few ties (the trees of before stay for all others), `evenLabels` works on packed lists, spots on one piece no longer add up that piece again each time, and `crossings` asks its tree for a few neighbouring triangles at once.

## Test results

### 2026-12-29 Large models: the first click on a part answers sooner

- New tests against the plain way: the cut of a sheet of 24,000 places both ways (same places, same cost), crossing pairs of two balls through each other (same pairs, order and depths; also for some triangles only and up to a limit), the order of numbers.
- New measurement in Chrome, only when asked for (`CHARM_BIG=0.3,1,2 npx playwright test big-models.perf` in apps/web): time to seeing, to being free, to the first click, pictures a second, memory. It makes its own figures; `CHARM_BIG_FILES` takes files of the computer.
- Before and after in Chrome, in turns on the same computer (76 to 98 % busy), made-up figures, the middle one of three runs:

  | Triangles | Seen | Checked and free | First click answered | Most memory |
  | --- | --- | --- | --- | --- |
  | 0.2 million | 2.8 → 3.3 s | 5.9 → 6.3 s | 5.6 → 5.7 s | 861 → 850 MiB |
  | 0.6 million | 4.0 → 3.1 s | 7.9 → 6.2 s | 20.7 → 14.9 s | 1438 → 1480 MiB |
  | 1.5 million | 4.3 → 4.2 s | 11.2 → 11.6 s | 39.8 → 33.0 s | 2442 → 2387 MiB |

  Only the first click is faster for certain: at 0.6 and 1.5 million each of the three runs after is quicker than each of the three before. Turning is as smooth as before, 51 to 56 pictures a second.
- The same figures with twenty holes, repaired, cut straight through and split into 11 parts, at 0.2, 0.6 and 1.5 million triangles: every saved part has the same fingerprint before and after.
- Times of that, each pair before → after (0.6 million three pairs, 1.5 million two): repair 75 → 87, 73 → 62, 74 → 71 and 339 → 264, 220 → 233 s; plan 78 → 98, 74 → 61, 80 → 60 and 184 → 191, 166 → 186 s; split 120 → 150, 113 → 99, 124 → 108 and 84 → 106, 74 → 76 s. They mostly go with the load of the computer (62 to 93 % busy): no gain is claimed. The plan at 1.5 million was a little slower in both pairs, too few to say whether that is the change.
