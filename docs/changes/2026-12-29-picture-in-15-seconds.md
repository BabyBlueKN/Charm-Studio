## Changelog

### 2026-12-29 A picture becomes a cutter sooner

- From choosing a picture to the finished set in 3D now takes 5.8 to 8.4 seconds where it took 6.1 to 10.8 on the same test computer. The lines, the outline and the solids are the same as before, to the last digit.
- The outline of the cookie shows after about half a second. Until now nothing was seen for 1.5 to 2.3 seconds. Then come the lines, then the set. The page says "Drawing the lines" in between.
- The lines of a picture are always drawn at one fixed size, but that work was done again for every size that was tried. It is now kept and used again. It is kept for the exact scale only: rounding the scale would have saved a little more, but moved lines of the jumpsuit by up to 0.09 mm.
- Reading the picture takes less than half the time. A new picture starts at once; only a changed setting still waits a fifth of a second.
- The first set of a visit took about two seconds longer than the next. The picture page now warms up the 3D engine with a small set that is thrown away. It does not do so when the page opens with a picture already in it, because the two would slow each other down.
- No size or default of a stamp, cutter or handle changes. The phone page has the shorter times, but not the early outline.

![Outline, lines, ready, 3D](picture-15-seconds/stages.jpg)

![The same lines before and after](picture-15-seconds/same-lines.png)

## Test results

### 2026-12-29 Picture to cutter in under 15 seconds

Middle of five runs, in seconds, from handing over the picture to the set drawn in 3D; the slowest in brackets. Old and new built versions in turns, on a cloud computer with four cores and no graphics card. "First" is a freshly opened browser with the picture page open for two seconds, "again" the next set in the same visit.

| Picture | Size | Outline seen | Ready | First: before | First: now | Again: before | Again: now |
|---|---|---|---|---|---|---|---|
| Jumpsuit | 75 mm | 2.3 → 0.5 | 7.0 → 5.1 | 10.8 (11.0) | 8.4 (8.4) | 8.0 (8.2) | 6.8 (7.4) |
| Jumpsuit | 100 mm | 2.1 → 0.5 | 6.0 → 4.5 | 10.0 (10.7) | 7.6 (8.4) | 7.8 (8.1) | 6.1 (6.5) |
| Goat | 75 mm | 1.5 → 0.5 | 4.6 → 4.1 | 8.4 (8.7) | 7.3 (7.8) | 6.1 (6.4) | 5.8 (6.1) |
| Goat | 100 mm | 1.5 → 0.5 | 4.6 → 4.1 | 8.5 (9.0) | 7.4 (7.6) | 6.3 (6.9) | 5.9 (6.2) |

- The goal of 15 seconds was already met on this computer before the change. Where the time went before, jumpsuit 75 mm, first: finding the outline and lines 2.0, widening lines and fitting the size 4.6, building the solids 2.6, drawing 1.1. Now 1.7, 3.2, 1.9 and 1.1.
- Same result: in all 80 runs the lines, the outline, the volumes and the bounds were identical before and after, at 75 and 100 mm; also at 65 mm (one run each).
- New tests: the lines are drawn once per exact scale and a later size equals one made alone (`keptLines.test.ts`); the outline comes before the lines (`artworkImport.test.ts`); picture to 3D in under 15 seconds, the best of two tries, and Cancel closing the page within half a second while the outline or the lines are worked on (`import.spec.ts`).
- Run here, all passed: every test of `packages/contours`; the kernel tests of cookies, evaluator, memory and stamps; `apps/web/src/contours`, `artworkImport`, and the tests of `tools`. In the browser: all of `import` (12), `picture-tools` (15), `carry` (14, 2 skipped), `sticker-border`, `separate-cookies` and `ungroup` (9), and the picture tests of `simple-start` and `phone` (14). TypeScript, ESLint and the production build passed.
- `a11y.spec.ts` opened a menu while a new set was still being moved clear of a box, which closes menus. With the quicker first set it lost that race every time; it now waits until the parts have their places.
- Not run: a computer with eight cores or a real graphics card, Firefox, Safari, the full suites, slicing. Nothing was printed; as the solids are identical, a print would show nothing new. Independent review pending.
- Seen on the way, not changed: the optional benchmark `artwork.perf.spec.ts` (only with `PERF=1`) expects volumes from an older version and fails on its picture tests. `main` itself gives the same numbers as this branch.
