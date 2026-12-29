## Changelog

### Print: paint support on a part of a split figure

- On the Print page of a split figure, "Paint support on" opens a part as it lies on the plate. Paint red where no support may come and green where it should. The time of the part is estimated again after each stroke.
- What hangs over has two colors: one where the face is hidden once the parts are together, another where it shows. Green on a face that shows is said at once, as support leaves marks there.
- What is painted stays with the part when the plates are arranged another way, and is still there after a reload. A painting that is too large for this browser to keep is said, and the others stay. While a part is painted, the rest of the panel waits, so that nothing turns or takes away the part. When the part lies another way, the page asks to look at it again. When it was cut or made another way, the painting does not fit any more and is left out, and the page says so.
- Our own support follows the painting too: it touches nothing red and stays 1.5 mm below it, and what it cannot reach of the green is left to Bambu Studio, but for slivers.

## Test results

### Painted support on split figures, 2026-12-29

- `packages/bambu3mf/test/paintCut.test.ts` (13), `apps/web/src/export/partMarks.test.ts` (5), `apps/web/src/printing/splitMarks.test.ts` (6). Browser: `apps/web/e2e/split-paint.spec.ts` (1).
- Sliced with `tools/bambu/paint-check.ts` (Bambu Studio, A1 profile), meters of line in the 4 mm below the left and the right wing of a small made-up shape: nothing painted 7.7 and 7.9; left wing red 0 and 7.8; support off with a green spot on the right wing 0 and 3.1, all at the spot; our own ribs with the left wing red 0 and 1.8.
- Six more, left and right: a round red spot of 16 mm on the right wing 7.8 and 5.7, none at the spot; wings that rise by 36 degrees 0 and 0, with the right one green 0 and 14.1; our ribs with nothing painted 1.8 and 1.8 of ours; with the red spot 1.8 and 1.6, none at the spot, and Bambu Studio adds one thin support of 0.1 g beside it where a rib no longer reaches; with a green right wing that shows 1.8 of ours and 8.5 from Bambu Studio.
- The estimate has too much support in grams, by up to 2.7 times (10.3 against 3.8 g with nothing painted), so the brush shows the time only until that is put right. The time is close: 42 against 46 minutes, 34 against 35.
- Thin ribs came as near as 0.14 mm below a red spot on a wavy underside, most often the one that stands against tipping. They now stay about 1.5 mm below it (1.35 mm at the least in 25 cases of that rib). This was worked out, not sliced.
- Nothing of this was printed.
- Not tested in print.
