## Changelog

### 2027-01-01: Rail room in Cut into pieces

- Fit my printer, the sizes beside a cut, and the largest size now use the same rail depth. They allow 4.5 mm along a cut axis and 9 mm between two cuts in a middle layer. An uncut direction gets no extra width.

## Test results

### 2027-01-01: Rail widths on bars

- All six new tests failed before the fix. All 45 grid tests passed after it with two workers. The 700, 725, and 960 mm bars and a 730 mm bar in three layers fit the 250 mm limit. The estimates covered the measured cut widths within 0.5 mm or were larger.
- Moving a cut to 248 mm produced a 252.5 mm piece that the fit check flagged as too big. A 490 mm bar needed just two pieces.
- Known exception on a stepped bar: when a joint has no room at the top, the cutter can reverse a bottom rail. A 100 mm span then measured 109 mm with both rails. The bottom estimate allows 104.5 mm. The cutter is unchanged.
- Lint passed on the changed files. Type checking passed on 2,150 project files including the new test. The full check found five errors in an unrelated ignored test. No browser or print check.
