## Changelog

### Fixed

- Print: our support also stands below a point of a part that begins in the air where its sides are steep. It stood beside such points, and they began over nothing.

## Test results

### 2027-01-01, claude/tips-in-air

- A place where the part begins in the air and is joined to nothing lower for 0.4 mm counts as hanging, however steep (`belowDefaults.tipMm`). Support reaches 1 mm round it (`tipRoundMm`), as one alone was dropped as too small. Nothing grows where there is no room for a layer to stay empty.
- Support may be 0.35 mm low (`lid.leastMm`, was 0.45), two layers of 0.2 mm, for points that begin 0.6 to 0.7 mm up.
- Of 25 such places on twelve parts of four plates 19 had support below them, now 24, for less than 1 % more of it. In a slice two pieces that began over nothing now lie on support.
- The new test fails without it. Nothing was printed.
