## Changelog

### 2026-12-25 - Parts that caught on each other come off

- **3D Splitter, natural parts:** a small lump behind a part, such as a bit of the head behind the hair, no longer holds it. The lump, or what is in its way, gives way, whichever shows less. Only little that shows may go, and next to nothing of another colour; where more would be needed, the parts check still says that the two catch.
- Nothing falls apart by it: all that gives way is looked at together, and a thin neck is only scraped where it touches.
- **A part held because only its visible skin was chosen,** such as the ruffle under a skirt, takes along the skin that nobody sees.
- A large piece that comes loose may be a part of its own, and in the last try a hidden piece goes along with the part.
- Something tiny that nothing can free stays on, instead of being cut off so that it cannot be put in again.
- The connector shown in the plan is the one the part gets: Taper stays a taper, Peg goes the way the part comes off, and one not known yet says Auto.
- A cut no longer stops for lack of memory where a long thin neck is scraped; it had fallen back to a plainer cut.
- Splits saved before come out as they were (the new rules are cleanup 17).

## Test results

### 2026-12-25 - Parts that caught on each other come off

- Typecheck, lint and build pass. Unit tests in four parts: 950 passed | 1 skipped (951);1042 passed | 10 skipped (1052) 923 passed | 2 skipped (925);949 passed (949).
- Browser tests (Chrome; clean-split, fit-test, many-colours, touch): 21 of 23 passed while the computer was also slicing. The two others (the seam of a shell in the groove; plans by name and lights up the row) ran out of time or of a few pixels, and passed two times out of two each when run alone afterwards.
- Six private figures cut with cleanup 17 and compared with cleanup 16, parts that still catch: 0 and 0, 0 and 2, 0 and 0, 1 and 2, 2 and 2, 0 and 2. On two figures the hair still catches on the face, a little more than before by volume, and on one a loose crumb is caught as well. One cut of the last but one figure still ran out of memory and fell back to the plainer cut.
- Not tried: the two older test figures (left out for now by the owner), and nothing was printed.
