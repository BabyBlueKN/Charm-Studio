## Changelog

### 2026-12-29 Mechanical: holes for screws, nuts and metal inserts

- A new group **Mechanical** in the tools of the tile Edit, with six kinds of hole: metal insert, screw hole, flat head, round head, nut pocket (from the face, or slid in from the side) and a hole the screw cuts its own thread in. M2 to M6. Press one, click the place, and it sits square to that face.
- The hole can be dragged, placed with numbers, given another size, and opened again later with a click. Every step is one undo.
- When too little plastic is left beside or under a hole, or it comes out on the other side, the panel says so and offers a smaller size or a shorter insert that fits.
- It works on shapes made here, where the holes are exact (also in STEP files), and on opened 3D models, which keep their colors and painted places and can have the holes taken out again.
- Sizes come from standards and makers' sheets, named behind the "?". The extra room for printing is not proven by a print yet.
- Designs with such a hole are saved as schema 32. All others are written as before.

## Test results

### 2026-12-29 Mechanical, holes

- Kernel: every kind and size is one closed solid, with the width of the table, on flat, slanted and round faces.
- Opened models: every kind and size leaves one closed body; widths measured on the result; triangles away from the hole keep their numbers; saved, opened, changed and taken out again to the last bit.
- The plastic round a hole is measured before and after cutting, also in a thin plate and one with a slanted underside.
- Painted places stay round a hole, also beside letters that were there before it.
- Browser: placing, another size, the thin wall warning, undo, dragging, opening again, every kind, an opened file; accessibility of the panel.
