## Changelog

### A saved file has no two points at one place

- **What was wrong.** A model can bring points doubled along its seams: where two colors or two pieces of its picture meet, each side has points of its own at the same places. The model looks closed, but its triangles are not joined there. Bambu Studio cannot close the outline of some layers of such a mesh. On one whole figure it refused to slice ("Object can't be printed for empty layer between … Maybe parts of the object at these height are too thin, or the object has faulty mesh"). On another it sliced, but changed layers by itself: 4.2 mm² of a support that should touch nowhere came out joined to the figure. Both were right once the points were joined. A mesh like that may also be behind older trouble with layers that were missing or different in Bambu Studio; that was not looked into.
- **What changes.** Wherever a mesh is written into a file (`appendTriangles` in `packages/bambu3mf/src/writer.ts`, which every 3MF of the app goes through: a model from 3D Imagine, split parts, several files, saved designs, cookie sets, test pieces), points that lie at one place are written once (`joinPoints.ts`). "At one place" is to a millionth of a millimeter, as the file writes them.
- **Nothing else of the mesh changes.** Every triangle stays, at its place in the list and with its corners in the same order, so colors and support painted on a triangle stay on it. A triangle whose corners would fall together keeps points of its own. A mesh without such points is written as before, byte for byte.
- **Two bodies that only touch are left alone.** A mesh that is closed as it is, and would not be once joined (two closed bodies that touch along an edge), is written as it is, as `connect` of the mesh package does when a file is opened.
- The import of parts for the list of several files joined such points already. This change is for the ways that did not, and for whatever comes later.

## Test results

### 2026-12-31, points at one place

- `joinPoints.test.ts`, a made-up box with a seam round its middle, where the lower and the upper half each have eight points of their own at the same places: 34 points become 26, 16 open edges become none, all 48 triangles stay with the same corners in the same order; also where the doubled points differ by less than the file can say. Colors and painted marks are handed on untouched. A box without doubled points is the same object afterwards. Two boxes that touch along an edge stay as they are. A sliver whose corners fall together stays, with points of its own. A file built from the seamed box has 26 points and 48 triangles.
- Privately, two whole figures as they come, with their doubled points, handed to the file builder after this change and sliced with Bambu Studio. NOT PRINTED. The figure with 1,346,895 points at 556,306 places, which Bambu Studio refused before: it slices, 134.2 minutes and 36.70 g, the same as from a mesh joined by a private script beforehand. The figure with 656,027 points at 554,616 places, which had 4.2 mm² of support joined to it: 0.00 mm², 522.2 minutes and 95.05 g, again the same as joined beforehand.
- Not looked at: files of cookie sets and test pieces before and after. Their meshes come from the app's own shapes, which have no doubled points, so they should be written as before; the unit tests of those files pass unchanged.
