# Mechanical: holes for screws, nuts and metal inserts (3D Editor, W-86)

General hardware only. Cookie parts, their handles and locks keep their own standard: the tools refuse parts of a cookie set.

## For the person

**Mechanical** in the tools of the tile Edit has six kinds of hole: metal insert, screw hole, flat head, round head, nut pocket, and "screw cuts in". Press one, and its shape follows the pointer over the parts. A click puts it there, square to the face. The panel at the right has the size (M3 first), and what that kind can be: length of the insert, close or normal, nut with six sides or square, from the face or from the side. The place is dragged in the view or typed, from the middle of the part. A click on a hole opens it again, Escape is done, Delete takes the hole away and not the part. Enter puts a new one in the middle of the view.

**Own numbers** is folded: hole, depth, head, slope. Typed numbers stay until a size is chosen or "The usual numbers" is pressed.

After each change the plastic round the hole is measured. When there is too little, or the hole comes out at the side or below, the panel says so and offers the shorter insert or the largest smaller size that fits.

## Sizes

All in `packages/defaults/src/mechanical.ts`, each with its source beside it (standards and makers' sheets). `HARDWARE_SOURCES` is what the "?" names. The room that printing adds (`print`) is our own choice and **not proven by a print yet**.

## The model

A hole keeps the numbers it was made with; the size and the fit only say what they were chosen by. So a table that changes later never changes a saved design.

- **Our own parts:** a step of the part's history, `Feature` of kind `hardware` (packages/document). The kernel cuts it exactly (`packages/kernel/src/occt/hardware.ts`), so STEP files have true cylinders. When the part gets taller, the hole stays on its face.
- **Opened models:** the triangles have the holes in them, and beside them `MeshNode.holes` keeps the list and what is needed to have the model back (packages/document/src/meshHoles.ts), the way a text on a model is kept. `cutHoles` of packages/mesh cuts them with Manifold in a worker and keeps the numbers of all triangles it does not touch, so colors and painted places stay. The model must be closed. After a resize the holes are made again in their own size, in the same undo step.
- Texts and holes on one model do not know of each other: the later one sees the earlier as part of the model.

`holeProfile` and `nutShape` are the one description of the shape, for the kernel, the mesh cutter and the preview. A design is written as schema 32 only when it has a hole.

## Next

Bolts, nuts, washers and threads; gears; then the most useful of the others. Each is a part of its own that lands on the plate.
