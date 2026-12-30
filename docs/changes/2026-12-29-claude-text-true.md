## Changelog

### 2026-12-29 Words on 3D models, joining and size: eight repairs

- New words stand on the model as soon as their place is clicked, so that their place and size can be seen before anything is typed. What is typed over them is the same undo step.
- Deleting new words on a model never takes back an earlier change of that model. Before, a block that had words, was repaired and then got new words came back as the first block when those were deleted.
- The size typed in for a model with raised words is the size that comes out, words included, also on a round or slanted side. Before, a block of 10 mm with words 1 mm high came out 21 mm high when 22 was typed with "Keep proportions" off. A size smaller than the words themselves is refused with a reason.
- Join refuses a part that touches none of the others, and names it. Before, only a pair was checked, so a third part that stood apart was accepted, and with a hole among the parts nothing was checked at all.
- Sunken words are refused wherever less than 0.8 mm would be left behind them, however narrow the triangles of the model are. Before, a side made of strips narrower than 0.001 mm was not looked at.
- Raised words that lie against another body are refused, as those that run into it were already.
- Words without a color of their own have the color that is most under them, whatever their height. Before, the sides of the letters counted too, so higher words could come out in another color.
- A line or a gap of a drawing that is too fine to be made (under 0.002 mm) is told. Before, it was left out without a word.

## Test results

### 2026-12-29 Words on 3D models, joining and size (branch `claude/text-true`)

- Every finding was first shown to fail on made-up shapes: `packages/mesh/test/textTrue.test.ts` (plates of 10 to 60,000 strips, bodies that lie on letters, fine gaps), `joinShapes.test.ts`, `apps/web/src/text/onModel.test.ts` and `apps/web/src/state/modelText.test.ts`. All pass now, together with the tests that were there.
- A pillow and a wedge with raised words, stretched to twice and to 0.6 times their depth, are within 0.002 mm of the size asked for. On flat sides the first try is exact.
- The check of a model with 4,000 strips under the words takes 11 s instead of 26 s; ordinary models take what they took.
