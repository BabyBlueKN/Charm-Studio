## Changelog

### 2026-12-24 - Cuts that leave nothing too thin to print (CX-65)

- **The cut through the groove of a shell** keeps clear of both its sides. It left a thin spike beside an arm, hair-thin flakes along the groove and a thread of the shell's rim on the body.
- **An eye keeps one printed line (0.42 mm) behind its rim.** Where a groove runs round the eye, its rim ran out to nothing, with slits right through it. Outline, room and plug are the same; the eye sits up to 0.7 mm deeper.
- **A cut that fails because the surface passes through itself says so**, with a button "Repair it" when the app can repair it. It said "Move the plane a little", which seldom helps.
- **A shell with round pins gets its brace more often.** Only the four best ways up were tried with a brace; they lie within a degree of each other and could all fail over the same pin. Now those that cost at most a quarter more are tried too.
- New splits only (cleanup 14). A split kept before is made again as it was.

## Test results

### 2026-12-24 - Cuts that leave nothing too thin to print (CX-65, branch `claude/clean-cuts`)

Windows, Node and Chrome. Two real figures of the owner at 150 mm, which stay out of the repository. NOT printed: no edge, seam or fit is proven.

- **Second figure, 11 parts and 12 parts (with the rim of the shell), and the first figure, 9 parts:** all parts closed and in one piece, before and after connectors. Volumes together 729883.9 -> 729885.3, 729428.7 -> 729429.2 and 386667.0 -> 386653.2 mm3 (the difference is the room between the parts).
- **Thin places named by the check before printing:** second figure 4 -> 2 (body), first figure 2 -> 0 (eyes).
- **The body beside the shell:** the spike is gone (reach to that side 48.12 -> 42.36 mm); skin with its other side nearer than 0.05 mm 86.0 -> 22.5 mm2, 0.05 to 0.1 mm 105.6 -> 38.4 mm2. The seam lies at most 1.65 mm from its line (was 7.60), and 0.2 % of it far from it (was 1.8 %).
- **The eyes:** slits through the rim 4, 4 -> 0, 0 on the first figure and 8, 2 -> 0, 0 on the second. Depth of the first figure's eyes 5.0 -> 5.7 mm. Room 0.160 to 0.17 mm between the slopes as before; the strip under the edge where eye and hole touch is no larger (first figure: 22 to 23 mm2, was 25 to 26).
- **Connectors of the second figure, 11 parts:** the same kinds in the same places, but the peg of the tail is 6.5 x 4.9 mm (was 6.5 x 6.5), and that of the left arm 7.5 (was 8). The body needs less support (420 -> 235 mm3), the shell about as much (3248 -> 3154).
- **A made-up shell with two pins, cut clean:** the best eight ways up fail over a pin, the ninth (7 % dearer) holds with 1.7 g. Before this it was offered tilted, with 9.5 g of support.
- **The shell on the plate:** its brace (5.1 g, was 5.2) is still found and the shell stands with it. "Could fall over from 2 mm up" is said of the ring round the shell, before and after: it lies too crooked for that brace. Open.
- **Kept splits:** both figures, replayed in Node from a split kept before this change, give all 11 and 9 parts equal in every corner, triangle and colour mark.
- New tests: `packages/mesh/test/cleanCuts.test.ts` (an eye in a groove, its room and that it comes out; the groove of a made-up shell; the choice of ways), `worker.problems.test.ts` (the words, and a sound body beside a faulty one is cut), `model-split.spec.ts` (the button "Repair it" in light and dark, 1440 and 768 px, axe, by keyboard; then the same cut is made).
- NOT covered by a browser test: the sentence for a model that cannot be repaired here. The two figures were also split in Chrome with Split it for me: 9 and 11 parts, no problem said. NOT DONE: a print.
