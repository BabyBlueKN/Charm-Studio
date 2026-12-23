## Changelog

### 2026-12-23 - The claws of a foot come off as one piece (cleanup 11)

- **3D Splitter:** "Split it for me" takes the small claws in front of a foot off as one piece, "Claws, left foot", in place of one piece for each claw. A figure with three claws on each foot gives two pieces, not six.
- The piece has one colour. The claws come off whole, down to the ground, and a strip 0.8 mm high under the foot joins them. The strip shows only from below, and low down between two claws. The seam runs along the edge of the claws' colour, not through the foot.
- It goes in from below. Its own shape holds it in its place: the claws lie against the foot, the strip in a hollow of the sole, with room beside and over it. There is no peg.
- It prints lying on its flat underside, without support. The hollow in the sole gets a little support where support is on for the body.
- Claws go together when each is small (150 mm² of skin at most), when they are at most 4 mm apart and when they point nearly the same way. One claw, claws far apart, large ones, and claws whose joined piece does not pass its checks come off one by one, as before.
- **Splits kept before come out exactly as they were.** New ones are kept with cleanup 11. A version from before says that it cannot open them.
- Nothing of this has been printed: how tight the piece fits, and how it holds, is NOT TESTED.
- New: `packages/mesh/src/clawRow.ts`; `splitterDefaults.clawRow`.

## Test results

### 2026-12-23 - Claws of a foot as one piece, Windows, Node, Chrome and Bambu Studio

- `packages/mesh/test/clawRow.test.ts` (11, new), on exact solids of made-up feet: three claws and two claws go together; one claw, claws too far apart, large ones and ones that point another way do not. The piece is one sound solid, lies flat with more than 93 % of what is seen of it from below, needs no support, stands, and comes straight down out of the foot. The foot stays in one piece on the ground, and no point of it between two claws is thinner than two printed lines. Also a smaller and a larger foot, and a wider gap.
- `worker.body.test.ts` and `worker.claws.test.ts`, by the app's own worker code: a made-up figure gives one piece for each foot; claws kept with cleanup 6, 8 and 9 are the same as before.
- A real figure in one colour (private). Bambu Studio, A1, 0.2 mm layers, both feet, support on: 0.64 g, 10 minutes, no filament change, no support, first layer 223 mm² for the two pieces (six single claws: 0.59 g, 10 minutes, 185 mm²). The other shape that was tried, the front of the foot cut off in two colours: 5.4 g, 43 minutes, 21 filament loads, support under its peg, and a seam of 27 mm across the plain skin of the foot.
- The front of one foot of the body, sliced alone with support on: 26 mm³ of support in the hollow for the strip, 0.8 mm high (single claws: none).
- Thin places on the real feet: in the lowest 0.2 mm the rounded edge of the sole beside the hollow has spots thinner than two printed lines, the largest 1.3 mm². Higher up, and on the claws, only the tips of corners are.
- Both real figures (private) in Chrome, split by "Split it for me": the one-colour figure gives 9 parts, with one piece for the claws of each foot; the other, which has no such claws in its plan, 11. The check before printing finds nothing in either. The two saved claw pieces, sliced from the saved files, give the numbers above.
- `model-split.spec.ts` and `clean-split.spec.ts` in Chrome, the unit tests of `packages/mesh`, `packages/defaults` and `apps/web/src/split`, typecheck, and lint of the changed files: passed, but for one. The speed comparison in `colourSeam.test.ts` (400,000 triangles, at most 1.25 times as long) failed in both full runs, by 3 and 6 %, and passed when run alone; this change does not touch what it times. After main was merged, the unit tests, `clean-split.spec.ts` and the tests of "Split it for me" were run again; the real figures were not.
- Not tested: a print.
