## Changelog

### Fixed

- A part that touches the plate with a point or a very small spot is no longer called good. Such a part got no brim at all and would have come off; now it gets its brim, and the page asks for a foot. In Bambu Studio one real part had 2.7 mm² in its first layer and nothing round it; now there are 196 mm² of brim.
- A joined foot is counted as large as it can really be made. Parts with a round or leaning bottom were called good with a foot although there was little room for one (139 mm² where 270 were counted on, under a real part 27 mm high). Such a part is now laid on another side, or the page says that it may fall over.
- Smooth support that already stands under a part counts: the page says "Good, on smooth support" instead of "Needs support". What hangs over the part itself, where none can stand, is said with its size.
- The smooth support is offered first. The hollow one, which is hard to take off, is offered only for a part that would tip over or where no smooth one can stand. Support is not offered to a part that would fall over anyway.
- The line above the list counts the same parts as the list. Before, it said one part while two were listed.
- The words about a brim no longer contradict the check "Stands by itself".

## Test results

### Position for me says what is in the file, 2027-01-01

- New tests, each failed before its mend: a part on a point, a part beside its little spot, a joined foot for such a part (`packages/bambu3mf/test/hold.test.ts`), a post with a round bottom (`position.test.ts`), the words and the order of the support on offer (`layWords.test.ts`, `ownSupportWords.test.ts`).
- One real part sliced in Bambu Studio before and after. Nothing was printed.
