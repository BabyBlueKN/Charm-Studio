# Mechanical: holes for hardware, bolts, nuts, threads, gears and others (3D Editor, W-86)

General hardware only. Cookie parts, their handles and locks keep their own standard: the tools refuse parts of a cookie set.

## For the person

**Mechanical** in the tools of the tile Edit has two rows. **Into a part** has seven kinds of hole: metal insert, screw hole, flat head, round head, nut pocket, "screw cuts in", and threaded hole. Press one, and its shape follows the pointer over the parts. A click puts it there, square to the face. The panel at the right has the size (M3 first), and what that kind can be: length of the insert, close or normal, nut with six sides or square, from the face or from the side. The place is dragged in the view or typed, from the middle of the part. A click on a hole opens it again, Escape is done, Delete takes the hole away and not the part. Enter puts a new one in the middle of the view.

**Own numbers** is folded: hole, depth, head, slope. Typed numbers stay until a size is chosen or "The usual numbers" is pressed.

After each change the plastic round the hole is measured. When there is too little, or the hole comes out at the side or below, the panel says so and offers the shorter insert or the largest smaller size that fits. In a hole that goes through, the plastic under the head, the nut or the bearing is measured too (`seatDeep`): in a plate thinner than that nothing would hold it.

**Parts of their own** has bolt, nut, washer and threaded rod. Press one and it lands on the plate; the panel has its size, head and length, and "Add a nut that fits" (or a bolt). Its name follows its size until it is named by hand. **Prints lying down** lays a bolt on its side, cut flat a little underneath: the layers then run along it and it is much harder to break. A low head and a rod always start that way, the others stand on their head.

## Sizes

All in `packages/defaults/src/mechanical.ts` (holes) and `bolts.ts` (parts), each with its source beside it (standards and makers' sheets). `HARDWARE_SOURCES` is what the "?" names. The room that printing adds (`print`) is our own choice and **not proven by a print yet**.

## The model

A hole keeps the numbers it was made with; the size and the fit only say what they were chosen by. So a table that changes later never changes a saved design.

- **Our own parts:** a step of the part's history, `Feature` of kind `hardware` (packages/document). The kernel cuts it exactly (`packages/kernel/src/occt/hardware.ts`), so STEP files have true cylinders. When the part gets taller, the hole stays on its face.
- **Opened models:** the triangles have the holes in them, and beside them `MeshNode.holes` keeps the list and what is needed to have the model back (packages/document/src/meshHoles.ts), the way a text on a model is kept. `cutHoles` of packages/mesh cuts them with Manifold in a worker and keeps the numbers of all triangles it does not touch, so colors and painted places stay. The model must be closed. After a resize the holes are made again in their own size, in the same undo step.
- Texts and holes on one model do not know of each other: the later one sees the earlier as part of the model.

`holeProfile` and `nutShape` are the one description of the shape, for the kernel, the mesh cutter and the preview. A design is written as schema 32 only when it has a hole.

## Walls round a hole

- `holeAsk` in packages/document says what is measured: each round part of the hole, its end, and what a head, a nut or a bearing rests on. For an insert its mouth counts too, which is 0.3 mm wider all round and where a thin wall bulges first.
- **Exact parts** are measured in the kernel (`packages/kernel/src/occt/holeWalls.ts`), on the solid without that hole: every face near it is cut down to the room the wall needs, and its exact distance to the hole counts. A face that looks the way the hole opens is no wall; a round top counts from where it is steep. It takes 0.1 to 1 second and runs off the screen's thread; the newest place is asked last.
- **Opened models** are triangles, so they are measured on those (`wallsRound` in packages/mesh).

## Threads

- **Shape:** the ISO 68-1 profile. The flanks of bolt and nut each stand back by their room (`boltRoomMm` 0.1, `nutRoomMm` 0.15, square to the flank). `threadShape` in packages/document is the one description.
- **Which sizes:** M6 to M12. Beside that room an M5 pair would overlap by 0.1 mm only, and M3 and M4 by nothing. For small ones the app says: metal screw and metal insert.
- **Own room:** a bolt and a nut may each have only so much that two alike still hold on to each other (`roomMost`): 0.16 at M6, 0.205 at M8, 0.245 at M10, 0.285 at M12. So any bolt and any nut the app allows for one thread hold. A thread of one's own stays when another head or nut shape is chosen.
- **Exact:** the kernel turns one cross-section once per pitch and sews equal turns together (`threadSolid`). Only the end turns are joined to head, tip or mouth. Joining a long thread in one go was slow and sometimes left an open solid.
- **Threaded hole:** a mouth with a flat step half a pitch deep, then the thread. The step keeps the first layer from closing the thread, and a cone that met the thread was slow to cut.
- **Mirrored parts:** a thread takes an ordinary bolt or nut whichever way its part is mirrored, by itself or with a group. The kernel makes it the other way round first (`isMirrored`), and an opened model gets its holes cut again in the same undo step (`MeshHoles.left`).
- **Outer size:** `mechPoints` gives the points that reach furthest, so a turned bolt knows its size without asking the engine, whose exact answer takes seconds on a thread.
- **Triangles:** threads are drawn and written a little coarser than other parts (`bolts.ts`, `mesh`). An M8 x 20 bolt at the usual fineness for files has half a million triangles.
- A design is written as schema 33 only when it has such a part, a threaded hole, or a hole of M8 and up.

## Gears

- **For the person:** one button, **Gear**. The panel has the kind (wheel, ring with teeth inside, straight bar), teeth, tooth size (the module), thickness, which way the teeth run, and the hole for the shaft: round, with a flat side, or with a key, and a collar with a screw. **A gear that fits** makes the second one, says how much slower or faster it turns and how far apart the shafts stand, and puts it apart for printing or where the two turn together.
- **Shape of the teeth:** `gearOutline` in `packages/document/src/gears.ts` is the one description. It is what the rack of ISO 53 leaves when it rolls along the gear: an involute, and at the foot the curve of the rack's rounded corner. The pieces follow both to 0.002 mm at module 2.
- **In a group or mirrored:** the second gear gets its place from where the first really is, with all groups round it. Beside a mirrored gear it is mirrored too, so slanted teeth still fit.
- **Few teeth:** the teeth move outward so far that their feet are not cut thin (`usualShift`): how far follows from the number of teeth, the pressure angle and the slant, 17 teeth at 20 degrees without slant being the limit. The distance of the shafts follows from that. When a design has thin feet, the panel says so and offers the usual number.
- **Rings** need at least 10 teeth more than the wheel in them, and their teeth end where the feet of the smallest wheel begin to be involutes. A ring for a wheel of under 17 teeth is made for that wheel.
- **Slanted teeth** keep module and pressure angle square to the tooth, so such a gear is a little wider than a straight one.
- **Which pairs are offered** (`gearPair` in `packages/document/src/gearPairs.ts`): only where the shafts have a distance, no tooth runs into another, and at every moment at least 1.1 teeth touch (`overlap` in `gears.ts`), with the room between the teeth counted in. Arrow teeth need the same thickness, because their middles must meet. Where a pair cannot work, the panel says why and offers the nearest number of teeth that does (`gearMatch`).
- **Limits measured at the real corner:** the wall over the groove for a key counts from the corner of the groove, and a slanted bar is as long as its teeth stick out.
- **Fine teeth:** the warning follows the nozzle of the printer in the project: a module under 3.75 lines, or tips under 0.9 of a line.
- **Room:** each side of each tooth stands back 0.05 mm (`gearDefaults.print.roomMm`), so two gears leave 0.2 mm along the line on which they push.
- **Exact:** the outline goes straight up or is turned on its way (`packages/kernel/src/occt/gears.ts`). Arrow teeth and rings are sewn from their faces: joining them looked at every face of every tooth and took minutes.
- `tools/gear-fit.test.ts` rolls pairs through a whole tooth where the app puts them.
- A design is written as schema 34 only when it has a gear.

## Others

Four that are used most, in `packages/document/src/fittings.ts` and `packages/kernel/src/occt/fittings.ts`, sizes in `packages/defaults/src/fittings.ts`.

- **Ball bearing**, a hole: its number (623 to 626, 608, 688, 6000 to 6002), pressed in or by hand. A seat as deep as the bearing, a mouth that opens a little, and a ledge. The ledge takes an eighth of the ring between shaft and outside, so it touches only the outer ring; that lies within what NSK and JIS allow for the 6000 series. For the small ones no maker's number was found.
- **Screw post**, a part of its own: for a metal insert, for a screw that cuts its thread, or open from end to end as a **spacer**. The wall round an insert makes the post twice as wide as the insert, round a screw it is as thick as the screw, and a spacer is as wide as the washer. Ribs of 0.6 of the wall, never under 1.2 mm.
- **Knob**: a star or a round one with grip, for an insert, a nut or a shaft. The rim is arcs that run into each other. It prints on its face, so the hole looks up and needs no support. The neck grows with the hole.
- **Hinge**: two halves on a screw or a piece of 1.75 mm filament, with flat screw heads in the leaves. The knuckles lie on the plate, so nothing hangs. It turns from flat to closed; a leaf thicker than half a knuckle is refused, because it would not close.
- **Room**, not proven by a print yet: seat 0.1 or 0.25 mm wider than the bearing, 0.3 mm between knuckles, 0.25 mm round filament.
- The holes of these parts are the holes of `mechanical.ts`, so a screw post and a hole in a part take the same insert.
- A design is written as schema 35 only when it has one of them.

## Solid plastic round threads

A screw or an insert holds in the plastic right around it, so that is printed solid whatever filling the part has (owner, Dec 29, 2026). Nobody has to press anything.

- **Which holes:** metal insert, "screw cuts in" and threaded hole, also in screw posts, knobs and opened models, and a printed nut. Holes a screw only goes through, nut pockets and bearing seats have none: the head, the nut or the bearing presses on a face, and under every flat face the slicer already prints closed layers.
- **How wide** (`mechanicalDefaults.solid`): twice the insert, after SPIROL's guide for printed assemblies; round a thread as thick as the screw, after the Hubs guide. It goes on 1.2 mm under the end of the hole, our own choice.
- **Nothing is kept in the design** as long as the holes are there. `solidZones` (packages/document) works the places out from the holes when a file is made, so they move, turn, are copied and undone with them.
- **Where a hole is now** (`solidFace.ts`): a design keeps the point where a hole was put, and the engine moves it to the nearest face when the part got another size. `solidZones` is given the finished shape and looks for the hole there. That is done where the design gives its places away (the file, the way to the 3D Splitter, joining), not later: after a cut the nearest face can be the cut. A pattern repeats the places with the holes.
- **In the file** (`packages/bambu3mf/src/solidRound.ts`) each is a round helper shape of its part with at least six walls and a filling of 100 %. It has no filament, and it ends where the part ends. It comes after all other places with a filling of their own, so it wins. A part that is full anyway gets none, unless a place in it has a lighter filling by hand.
- **Through the 3D Splitter:** the places are written into the GLB that goes there (`packages/io/src/solidPlaces.ts`), so they are still known after a reload. A place counts only in the part that still has the hole after a cut.
- The Print page says it in one line, and time and filament count it in. STL and STEP cannot carry it; the message after saving says so.
- **Where the holes themselves are gone,** a model keeps the solid places alone (`MeshNode.solid`, schema 35): a part that comes back into Edit from the 3D Splitter, and one that was joined with another part. They grow with the model. A part with a text on it still has its holes beside its triangles.
- **On a sheet of several files** (print/sheet.ts) a GLB file of ours and the model in view bring them along, through every turn and size. A 3MF file has them only as helper shapes of the slicer, which are left out there; the list says so. An STL file never had them.
- A part that only lies on the hole, such as a lid with a hole for the screw, gets no ring. A thread that goes through everything has its ring as far as the way is open; a part joined behind it stays as it is.
- When the wall beside a hole is enough for the insert but narrower than the ring, the panel says that it holds best with more.

Why both walls and filling: `tools/bambu/solid-round-check.ts` slices a block at 15 % with an M3 and an M4 pocket and measures the ring in the G-code (Dec 29, 2026, A1, 0.2 mm layers).

| Way | Ring round the hole, weakest layer | Just under the hole, weakest layer | Time and plastic |
| --- | --- | --- | --- |
| Nothing | on average 59 % (M3), 40 % (M4) | not noted | 21 min 39 s, 8.07 g |
| Filling of 100 % alone | 80 % (M3), 86 % (M4) | not noted | 25 min 5 s, 9.14 g |
| Six walls alone | 100 % | 83 % (M3), 73 % (M4) | 25 min 32 s, 9.73 g |
| **Both** | **100 %** | **100 %** | 25 min 34 s, 9.74 g |

Could it be quicker with many holes? Measured Dec 31, 2026 on a plate at 15 % with 18 holes (A1, Bambu Studio 02.09.02.65). The last column: how full the weakest layer is, against the fullest way.

| Way | Time and plastic | Weakest layer |
| --- | --- | --- |
| **Both, as now** | 127.8 min, 40.07 g | 92 % |
| Filling alone | 109.9 min, 37.06 g | 77 to 92 %, one layer 0.8 to 1 mm under the top |
| Filling alone, whole part with six walls | 113.1 min, 41.93 g | that layer 84 to 90 % |
| Filling alone, whole part with four walls | 114.3 min, 40.29 g | that layer from 80 % |
| Filling alone, closed layers all the way | 107.2 min, 37.11 g | that layer from 77 % |

The weak layer is where the closed layers under the top begin. Both stay: walls hold inserts best, and no quicker way was full in every layer. A part with two to four holes loses only a few minutes.

The rest of the block stays at its own filling. `tools/bambu/mechanical-test-a1.ts` makes the test piece for a real print and measures the same there.

## Next

Not built, in the order they would help: pulley for a round belt, snap hook, dovetail, keyhole to hang a part on a screw, hinge that prints in one piece. For the last three no published sizes for this way of printing were found yet; they need test prints first. Mechanical parts through the assistant's commands are open too.
