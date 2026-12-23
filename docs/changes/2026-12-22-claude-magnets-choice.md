## Changelog

### 2026-12-22 - Magnets between parts, chosen in the 3D Splitter (CX-47)

- **Two parts can be held by magnets instead of a glued peg, so that they come apart again.** Under Pegs and magnets, choose a joint and then Magnet; or open "Magnets, so that parts come apart again" and take "Magnets in all joints". Eight common sizes, or a typed one. The magnets are bought and glued into round pockets. They are never printed and never in a saved file.
- **Each size says whether two, one or none fit in that joint.** Where none fits, the panel gives the reason, the largest size that does fit, and what holds the joint instead: a glued peg, its own seat, or only glue. One click takes the smaller size, another leaves the peg out.
- **How many:** as many as fit, two in each part, one with a peg beside it, or one on which the parts can turn. How hard they hold is an estimate, and says so.
- **Magnets in all joints** is one step. With "Where there is too little room, use a smaller size" on, a joint takes the largest size that fits, and two smaller magnets instead of a single one on which its parts could turn, if those hold as hard. It then says how many joints got which size, which parts can still turn, which joints got none and why, and what holds those instead. Eyes and other parts in a seat of their own are left alone unless you tick them.
- **Glued all the same:** when two parts with magnets are also tied together through glued pegs elsewhere, a warning names them and leads to the joint in the way.
- **What to buy and which way round:** "Magnets to buy" lists sizes and numbers. Every magnet gets a pen mark on the same side, and a red dot in the 3D view shows where the mark faces you. Parts put together right pull; turned by half, two pairs of magnets push each other off.
- **The assembly sheet** shows both faces of every joint with magnets, with the marks, what to buy and the warning. Each step says whether glue goes there. The pictures on the sheet are lit from the side you look from, so that faces that look down are no longer dark. At the bottom of a deep seat the picture looks in straighter, so that its edge does not hide the magnet.
- **The check before printing** knows the pockets: a wall under 1.2 mm beside or behind one, and a level roof over 10 mm wide in the way the part is printed.
- **Kept with the split:** undo and redo work, and magnets stay with their parts when a part is cut or smoothed again. A version from before magnets does not open a split that has them, and says so, rather than losing them without a word. A split without magnets is kept and comes out as before.
- **The assistant** can read and set all of it (step `join`).
- **"Not for children: swallowed magnets can kill"** stands wherever magnets are chosen, listed or saved, and on the sheet in full.
- **A magnet test piece** with five rooms round the magnet is saved from the same place. Type the one that fits best as "Room around a magnet".
- Values are in `magnetDefaults`. NOT TESTED in print: room, depth for the glue, walls and hold.
- Known: every choice works out all pockets and pegs of the figure again, which takes a while on a large one.

## Test results

### 2026-12-22 and 23 - Magnets in the 3D Splitter (CX-47) - Windows, Node, Chrome and Bambu Studio

Measured on two real models, 150 mm high (private, not in the repository): 11 parts with pegs, and 13 parts of which most sit in seats of their own.

- PASS - pockets on the finished meshes, measured by a script that uses none of the engine's maths: 118 pockets in 8 sets (three joints with three sizes, all joints, all joints with seats too, all joints at 10 × 3 mm). Each has the width asked for, lies wholly inside its part and lines up with its partner (0.000 mm, 0.000° off). Thinnest wall to the skin 1.20 mm, to another cut 1.29 mm, to a glued peg 2.36 mm. Marks are right in every pair: put together right they pull, turned by half two pairs push. No file for a magnet. These sets were made before "two smaller ones rather than one that turns"; that choice has unit tests.
- At 10 × 3 mm without smaller sizes the second model takes no magnet and says why; the first takes them in 6 of 7 joints.
- PASS - splits kept by main, opened again with this version: the same 12 and 13 files, byte for byte, as main when the parts stand as cut, and the same content when kept again. Turned for printing, 1 and 2 files differ from main; they are the same with this branch's code from just before the magnets, so that comes from the new way up of shells, not from magnets. `kept.test.ts` (new) pins six settings with numbers taken from main's code.
- Sliced for an A1 (Bambu Studio on the command line, 0.4 mm nozzle, 0.20 mm Standard, PLA Basic): 10 parts with pockets. In 10 of 11 pockets that open down, tree support reaches in, up to about 19 mm²; in the 21 that open sideways or up, none. It must come out before the magnet goes in, and the sheet says so.
- PASS - both models in Chrome, with magnets chosen by clicking: 3 joints one by one, then all; saved, sheet, reload and saved again. The check before printing finds nothing in the first model. Finding which sizes fit took 21 to 71 s for a joint, making the pockets 14 to 43 s, all joints 60 s, on a busy computer.
- PASS - `packages/mesh`, `packages/render`, `packages/defaults`, `apps/web/src/split`, `src/state` and `src/ai`: 1166 tests, 4 skipped. Browser `magnets` (new), `model-split`, `clean-split` and `parts-check`: 64 of 64. Typecheck, and lint of the changed files.
- NOT TESTED - a printed part: whether a magnet goes in, how hard it holds, whether the glue holds. Other printers and slicer settings.
