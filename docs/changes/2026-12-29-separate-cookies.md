## Changelog

### 2026-12-29 Two cookies in one picture

- A picture with two or more cookies in it was made into one set: one stamp plate and one cutter around all of them. Up to about 5.5 mm apart nothing said so. The panel of the stamp and of the cutter now says it in plain words, with one button, "Make separate cookies". Each cookie then gets its own stamp, cutter and handle, at the size it had and with the same settings. Small shapes beside a cookie go with the cookie they are nearest to. It is one undo step. The drawing behind the picture and a handle placed by hand go away, and the note says so.
- A shape counts as a cookie of its own from 20 mm wide and deep, and from a quarter of the area of the largest one (`separateCookieAdvice`). This is advice, not a size of the standard: no size of a stamp or cutter changes.
- The button is not offered for words, for a stamp of a fixed shape, or while a part or a piece is locked.
- The message for two outlines that fit neither one blade nor two is in plain words too. The stamp plate always joins its pieces, so it is not expected on a normal set.

## Test results

### 2026-12-29 Separate cookies

- Unit tests, one worker: the finder (3), the note on built parts at 0.5 to 12 mm apart (2), the words (5), and the button with undo and the cases where it is not offered (2) passed. TypeScript, and ESLint on the changed files, passed.
- Before the change, two 20 mm wide shapes at 14 distances from 0.3 to 25 mm gave one joined cutter every time, with a note only from 6 mm on.
- The browser test `separate-cookies.spec.ts` is left to GitHub. No full suite on this computer, no slicing, no printing. Independent review pending.
