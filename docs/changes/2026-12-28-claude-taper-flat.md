## Changelog

### A taper from the edge, then one flat face
Hair and other parts that come straight off now have a clean joint behind the seam: it tapers in from the very edge and then goes flat, instead of a curved face that followed every bend. Both parts lie flat against each other there, and the room between them is on the taper, 0.2 mm, with 0.1 mm at the flat face. Splits saved earlier are made again as they were. No peg is built on that face. It stays plain, or gets 1, 2 or 3 holes for loose pegs, in both parts and well apart (Connectors, "Add holes for loose pegs", then the joint). That stays so when one of the two is cut again later. Where the part would become a thin shell, such as a long lock beside the head, or where nothing becomes flat, the cut and its peg are as before. Of several ways for a part to come off that are about as clean, the one with the most flat face is taken. No joint of this kind has been printed yet.

### No connector stays without one

- Asked for no connector, a part that gets no flat face is cut as before instead of coming with a peg built on. What stood above the plane of a flat face is no longer counted as flat.

## Test results

### Taper and flat face
* A ball with a wavy cap: more than 40 % of the hidden face lies in one plane (under 20 % before), both parts are closed, the cap comes off freely and the face takes from the cap only. `packages/mesh/test/pull.test.ts`.
* The room: 0.2 mm on the taper, 0.1 mm on the flat face, 0.15 mm at the seam. `packages/mesh/test/jointRoom.test.ts`.
* A tongue of the joint 0.9 mm wide stays on the seam; without that rule it stood up 1.4 mm as a thin blade. `packages/mesh/test/pull.test.ts`.
* Nothing stands on the flat face; none, 1, 2 or 3 loose pegs, each with a hole in both parts, more than 8 mm apart on a ball of 30 mm. `packages/mesh/test/pull.test.ts`.
* A flat face that leans 35 degrees from the way its part comes off gets its pegs along that way, whichever part comes first. `packages/mesh/test/pull.test.ts`.
* A head of 40 mm with a wide lock far down one side: the hair keeps more than 90 % of what the older cut leaves it (71 % without the limit). `packages/mesh/test/pull.test.ts`.
* Behind the flat face the hair of six real figures, 150 mm tall, is at least 2 mm thick on 99 % of it, from 2.5 mm beside the seam on.
* A split saved with cleanup 23 is cut again as it was: the same parts, checked against the version before. `packages/mesh/test/pull.test.ts`, `apps/web/src/split/worker.pull.test.ts`.
* Real figures: see the pull request. Nothing printed.

### No connector stays without one

- `worker.pull.test.ts` and `pull.test.ts`: 50 tests pass, with a new one for a part without a flat face, once with Automatic (one peg) and once with None (no connector). Types and lint pass.
