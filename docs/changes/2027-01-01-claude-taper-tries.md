## Changelog

### Faster automatic taper comparisons (2027-01-01)

The automatic split keeps the best cut while it checks the other side and a finer seam. It restores both pieces if the first cut wins. It skips duplicate refused lines on the same piece and stops trying depths when the projected line crosses itself. A groove that moves the line still gets its own chance.

Both walls share the same lid or groove sheet. The wider floor allowance reuses the measured cut only when the floor falls between the two limits. The order of choices, tolerances, saved settings and fallback cuts stay the same.

## Test results

### Automatic split on synthetic figures (2027-01-01)

Compared d8243184f with the working tree using the app's model and worker code in Vitest. The temporary runner opened colored OBJ triangles, requested eight parts and accepted the plan. Times cover cutPlan only, rounded to milliseconds. Each is one run with up to two test workers active. The ring had no cut. The ten original color schemes did not enter the automatic taper search. The extra doll is the same 49 mm ball head with blue below 10 mm, orange above 27 mm and red between.

All 26 pieces matched by key and SHA-256 of the worker's positions, indices and hidden flags. Each piece's cut check and every complete cut record matched as well, including seam points, side and joint settings. The doll kept one 2 mm taper on the part side and the same three fallback cuts.

| Figure | Pieces matched | Before ms | After ms | Taper calls before / after | Wall tries before / after |
|---|---:|---:|---:|---:|---:|
| Ball head | 2 | 56 | 58 | 0 / 0 | 0 / 0 |
| Flat skirt | 2 | 4379 | 4494 | 0 / 0 | 0 / 0 |
| Bulging hem | 2 | 4392 | 4413 | 0 / 0 | 0 / 0 |
| Sitting | 2 | 28 | 21 | 0 / 0 | 0 / 0 |
| Arms out | 2 | 35 | 36 | 0 / 0 | 0 / 0 |
| Cape | 2 | 23 | 37 | 0 / 0 | 0 / 0 |
| Window box | 2 | 1789 | 1840 | 0 / 0 | 0 / 0 |
| Thin sign | 3 | 1305 | 1317 | 0 / 0 | 0 / 0 |
| Ring | 1 | 0 | 0 | 0 / 0 | 0 / 0 |
| Cup | 3 | 9851 | 4945 | 0 / 0 | 0 / 0 |
| Three-color doll | 5 | 157684 | 125522 | 17 / 17 | 229 / 149 |

Each row below is one worker taper call in order. A wall try counts one entry into toolFor, including an early rejection. The 17 calls took 133132 ms before and 99404 ms after. All used 1 mm spacing. Each pair tried the same line on opposite sides. Lines A through E were on the whole doll and F through I on piece 0.2. The outcomes matched. A seam over 1.5 mm from the line was refused.

| Try | Line | Raised side | Before ms | After ms | Walls before / after | Result |
|---:|---|---|---:|---:|---:|---|
| 1 | A | Body | 10202 | 6540 | 18 / 12 | Too thin behind the loop |
| 2 | A | Part | 8413 | 7162 | 8 / 8 | Seam off by 2.280 mm |
| 3 | B | Body | 10538 | 6724 | 18 / 12 | Too thin behind the loop |
| 4 | B | Part | 7821 | 6465 | 8 / 8 | Seam off by 7.057 mm |
| 5 | C | Body | 10928 | 6848 | 18 / 12 | Too thin behind the loop |
| 6 | C | Part | 8131 | 6769 | 8 / 8 | Seam off by 7.065 mm |
| 7 | D | Body | 4612 | 3191 | 18 / 7 | No material inside the loop |
| 8 | D | Part | 5136 | 3904 | 18 / 7 | Still attached beside the loop |
| 9 | E | Part | 1764 | 1784 | 1 / 1 | Kept, no reported offset |
| 10 | F | Part | 9817 | 6216 | 18 / 12 | Too thin behind the loop |
| 11 | F | Body | 8241 | 6974 | 8 / 8 | Seam off by 2.292 mm |
| 12 | G | Body | 10388 | 7006 | 18 / 12 | Too thin behind the loop |
| 13 | G | Part | 8274 | 7259 | 8 / 8 | Seam off by 8.009 mm |
| 14 | H | Body | 10893 | 7526 | 18 / 12 | Too thin behind the loop |
| 15 | H | Part | 8025 | 7154 | 8 / 8 | Seam off by 7.166 mm |
| 16 | I | Body | 4616 | 3582 | 18 / 7 | No material inside the loop |
| 17 | I | Part | 5333 | 4300 | 18 / 7 | Still attached beside the loop |

All 137 tests passed in eight files covering joints, joint placement, worker seams, recipes, edge tapers, curved cuts, rim clearance and natural joints. Regression checks first reproduced a repeated winner, eight calls for four refused choices, six projections of a crossing, four floor checks for two walls and two builds of one groove sheet. No test limit changed.

Typecheck, ESLint on changed files and change file validation passed. Repository lint found 14 errors in two unrelated ignored browser test files. A separate spelling check flagged four lines in another ignored test. Those files were left alone.

Self-review only. No full suite, browser timing, private saves, slicing or physical prints. The earlier 34.6 second result was on another revision.
