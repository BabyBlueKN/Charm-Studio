## Changelog

### Fixed
- A small ledge that stands out over nothing is now named in "Check before saving", and after slicing in "Look at these", however small it is, as soon as it stands out further than about two and a half lines (1 mm with a 0.4 mm nozzle). Before, anything under 2 mm² was dropped first, so a ledge 1.6 mm out and 1 mm wide passed every question and was printed over nothing. A tip that begins by itself is still told as what it is, and the strands of a braid are not taken for ledges.
- The time and the grams of our smooth support are now what it really adds to the plate: the plate with it less the plate without it, its brim included. Before they came from its size alone, which was up to 2.6 times too long for small ones and up to 38 % too light.

## Test results

### 2027-01-01, claude/hunt-support-mends
- Ledges: new cases in `packages/bambu3mf/test/hangs.test.ts` (a ledge at three heights and in four layer heights, a shorter one, one with support below it, one right above the plate, a braid of three strands), `apps/web/src/print/checkRules.test.ts` and `apps/web/src/printing/lookFor.test.ts`. They fail without the change. Of 17 real parts the same 8 are named as before, and 9 are not; 6 made-up braids: none before, none after. In 35 sliced files, two of them that ledge, one further part is told: two edges that lie 1.1 and 1.6 mm out from the lines below. Nothing was printed.
- Smooth support: `tools/bambu/supportAdds.test.ts` keeps five made-up parts near ten slices of Bambu Studio's command line, each with and without the support: grams 2 % too low to 5 % too high but for a bowl (6 % too low), time right for wings, 14 % too short for the bowl and 21 to 24 % too short for thin round ones. Before: 26 % and 72 % too long for two of them and 15 % too light for a third. Against 24 more pairs: 0.91 to 1.31 times the grams (the largest is 0.1 g) and 0.68 to 1.19 times the time; before 0.62 to 1.07 and 0.69 to 2.6.
