## Changelog

### Fixed

- "Position for me" takes the side that needs no support where it prints as well and costs about the same. Before, a part was called good as it lay although support was then made under it, and a quarter turn would have done without. The page says that it was turned for that, and how much higher the part is now.
- A part that prints without, but has smooth support made under it, is called "Good, on smooth support" and not simply "Good".
- The area under a round bottom is what really touches the plate. A ball was said to lie on 41 mm²; its first layer is 5 mm².
- "Look at these": the joined foot of a part counts when the printed layers are looked at. Before, a part was still said to wobble or fall after its foot was made. Smooth support that only stands beside a part does not count as a foot.
- The same look names the area the part itself stands on, without its brim (46 mm² were named for a post that stands on 16).
- The joined foot and the smooth support of a part were never handed to that look on the page, as they were searched under another name. So its own foot is now known there, too.

## Test results

### Position for me and the look at the layers, 2027-01-01

- New tests, each failed before its mend: a block with a small shelf, a ball (`position.test.ts`), the words (`layWords.test.ts`), a thin tower with a foot, with support beside it and with a brim (`lookFor.test.ts`), and the way from the file to the page (`oneJob.test.ts`).
- A large figure of 13 parts sliced in Bambu Studio, as it is and with joined feet under two parts: the code of the page now knows foot and support of every part that has them, and the other findings are word for word as before. Nothing was printed.
