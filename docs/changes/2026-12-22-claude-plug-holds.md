## Changelog

### 2026-12-22 CX-55: a part on its own plug gets no loose peg that locks it

- **3D Splitter:** a part that sits in the body on its own plug, such as the belly of a figure, no longer gets a loose peg to a third part beside it that is joined to the same body. That peg went another way than the plug, so the part could not be put in. The list says "held by the other parts already". A peg turned on there by hand is still made.
- Found by "Check before printing" (CX-49) on a real figure.
- Splits kept before keep their pegs as they were (peg layout 4 for new ones); any change to the pegs lays them out the new way.

## Test results

### 2026-12-22 CX-55: a part on its own plug gets no loose peg that locks it

- `packages/mesh/test/pegs.test.ts` (28 tests, one new): a body, a belly on a plug 10 mm deep and a strip under both, in both orders. With layout 3 the belly gets a peg to the strip; with layout 4 it gets none, the strip keeps its pegs to the body, and the belly pulled out 3 mm meets nothing.
- A real figure in one colour, in Chrome: the check before printing found three parts that do not go in before, and two now (an open mouth, and a strip under the tail; both are being worked on). The belly is no longer one of them.
- A turtle with 11 parts, in Chrome, with layout 3 and with layout 4: the same 15 joints with the same pegs, and the check finds nothing.
- Chrome, `model-split` and `clean-split`: 56 of 56.
- Not tested: slicing and printing.
