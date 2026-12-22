## Changelog

### Split it for me: the tail is a part of its own, cut where it goes in under the shell (CX-41)

- Owner, 2026-12-21: the tail is a separate part, and the shell must not stay attached to it. Until now a tail was cut flat somewhere out along itself, and what was left of it under the shell went with the shell's rim, so the shell carried the tail's root.
- A tail is now cut like an arm or a leg: along the edge where its colour ends (`splitterDefaults.edgeCut.kinds` has `'tail'`), with the same cut behind the seam (`cutAlongLoop`): inward at 45 degrees to one flat floor, the recess 0.4 mm deeper than the piece and 0.15 mm wider beside the wall, touching only in the 0.2 mm strip under the seam, one peg across the floor. It comes off before the shell; the shell's rim then goes straight across where it sat. Only what is left of a limb cut flat still goes with the rim.
- New `limbLoop` (`packages/mesh/src/limbEdge.ts`) gives the plan the line, the way the limb comes off, and whether the line lies in a groove. The plan in `apps/web/src/split/worker.ts` calls it in place of `limbAtColour`, `edgeLoop` and `wayOffLoop` one after the other.
- A tail of the body's colour comes out from under the rim, which lies over a part of its root only: the rest of its edge is the shortest line across its own colour under it. So a tail needs less of its edge along a change of colour than an arm or a leg: new `limbEdge.tailColourShare` 0.35 (arms and legs keep `leastColourShare` 0.6).
- A limb that lies against what it comes out of, a curled tail against the back of a shell, has its edge in a groove, and a cut closed straight above the line is refused there. When the limb's skin leans out over more than `edgeCut.grooveShare` (0.5) of the line, the plan marks the cut `rim: true`, and it goes on outward through the groove as the rim of a shell does. The step that is stored is the same loop step as before (`loop.rim`); no recipe format, cleanup or peg layout changed, and saved splits replay as they were.
- When no such edge is found, or the cut along it fails, the tail is cut flat as before.
- NOT TESTED in print.

## Test results

### 2026-12-21 · Tail cut where it enters the shell (CX-41) · Windows, Node 26

- New `packages/mesh/test/tailEdge.test.ts`, 7 tests, on two made-up figures:
  - A figure of about 110 mm (body, head, arms, legs, a tail of 5 mm radius low on its back, all of one colour) with a shell of another colour on its back whose rim lies over the upper half of the tail's root. As an arm the tail would stay flat (46 % of its edge along a change of colour); as a tail it gets its edge.
  - The tail comes off whole along that edge: both parts closed, the piece 0.85 to 1.4 times the rod, one flat floor smaller than what the seam goes round, a wall, the floor of the recess 0.4 mm under the floor of the piece (measured on the two meshes), the seam within 1.5 mm of the rim wherever the rim lies on the tail (more than 30 % of the way round), one peg across the gap.
  - The same figure turned by 90, 180 and 33 degrees about z (facing +x, +y and askew), the front found from the shape each time: the tail is found within 3 mm of the same tip, comes off the same way (within 11 degrees), and the piece, its floor and its line agree with the unturned one within 5, 20 and 15 %; floor gap 0.4 mm and one peg each time.
  - With `grooveShare` set under what this tail leans, the cut is marked for the groove, and cut that way gives the same piece on the same floor.
  - Two balls as body and shell with a groove between them and a tail out of the groove: the tail is cut first, then the shell along its rim, straight across where the tail sat. The shell has none of the tail's skin and under 3 % of what came off with it (slivers beside the seam), under 1 % of its own area in the body's colour; the tail has one peg, body and shell one.
- `npx tsc -p tsconfig.json --noEmit`: passes. `npx eslint packages/mesh packages/defaults apps/web/src/split`: passes.
- `npx vitest run packages/mesh/test/{tailEdge,curveCut,edgeLoop,limbs,limbEdge,pegs,inlay}.test.ts apps/web/src/split`: 13 files, 116 tests pass.
- Measured on the owner's Squirtle (private file, 150 mm tall, 393 778 triangles), by a script outside the repository that makes the plan's limbs and shell as the worker does and cuts them with `cutAlongLoop` and `pegParts`; not run in the app:
  - The tail's edge: 106 mm along a change of colour, 38 mm across its own colour under the rim; its skin leans out over 82 % of the line (arms 9 and 11 %, legs 0 %), so it is cut through the groove. Closed above the line the same cut is refused.
  - The tail part: 43.1 cm3, 26 x 70 x 44 mm (before: 27.6 cm3, 26 x 38 x 44 mm, with a flat face of 728 mm2 in the middle of the tail). Floor 263 mm2, 6.0 mm behind the seam, wall 472 mm2, floor gap 0.4 mm, gates pass. The seam lies at most 2.4 mm from the line, 2.2 % of it further than 1.5 mm. The wall could not be evened out (`even` false).
  - One peg between tail and shell, 8 x 8 mm, 6.2 mm into each part (before 13 x 13 mm in the flat face).
  - Skin of the tail's own colour that hangs together with the tail (7 756 mm2): on the tail part 6 873 mm2 (before 4 396), on the shell 752 mm2 (before 3 228), on the body 129 mm2 (before 132). Of the tail as the limb was found, the shell has 0 mm2 (before 742).
  - The shell's skin by colour, before and after, mm2: brown 13 665 and 13 637, white rim 6 011 and 5 977, blue 3 223 and 754.
  - The other cuts are as before: legs, arms and head unchanged; the shell's rim cut passes (seam 5.7 % further than 1.5 mm from the rim, allowed 10 %; before 4.1 %).
  - Support, estimated (`wayOf`, `bestWayUp`): the tail standing on its floor 895 mm3, touching 207 mm2 of skin that shows; laid its best way 339 mm3 and 229 mm2. Cut flat it needed 6 mm3 and 9 mm2. The shell 20 337 mm3 (before 19 594).
- Still open: 752 mm2 of blue stay on the shell. It is the end of the tail's root under the rim, a wedge below the 45 degree wall of the cut: on this model the tail does not run into the body there but ends in a cap under the rim, and the seam is where it goes in under the rim. A cut along the whole of the tail's contact (found with a longer reach) is refused: that line bends round the rim and has no one flat floor behind it.
- Not done: no run in the app or the browser (the worker's plan was typechecked, and its calls were run by the script only); the fall back to a flat cut when the tail's cut fails was not run; no slicing, no print. Self-review only, not an independent review.
