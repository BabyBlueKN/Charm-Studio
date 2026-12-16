## Changelog

### "Will it cut?": thin parts of the cookie (W-29)

- The app looks for parts of the cookie so narrow that the dough may tear: a neck between two wider parts, a long thin arm, or a piece that is thin all over. They are red on the preview cookie, and the cutter's panel and the Check step say so in plain words.
- "Make it wider" widens only those parts to 3 mm, in one undo step. The picture does not change. It is not offered for words that can still be edited or for a stamp with a shape of its own, where widening would lose the words or have no effect.
- Ordinary points, such as those of a star or a heart, are not reported.
- Advice only: nothing is refused and no manufacturing value changed. The 3 mm limit (`doughAdvice` in `packages/defaults`) is a habit of cutter makers, not a measurement; it is corrected after the first real cookies.

## Test results

### W-29, 2026-12-15

- `packages/contours/test/dough.test.ts` (12 tests): a tail and a neck are found with their width to 0.1 mm; points of 36 degrees and more, short stubs and every ready-made shape at 65 and 40 mm are not reported; after widening nothing is thin, for three edge margins, and only the thin part grew.
- `apps/web/e2e/will-it-cut.spec.ts` (2 tests): note, fix button, unchanged picture, undo, and no note for a wide tail.
- Not tested: real dough.
