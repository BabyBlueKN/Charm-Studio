# Print-ready parts: orient, support, split and join

Owner request, 2026-12-15, for the 3D Editor tab. Design only; nothing here is built yet. It follows [FRIENDLY_UI](FRIENDLY_UI.md) and the rules in AGENTS.md (exact geometry is the truth, no unverified claims).

## 1. See the filament you will print with (W-23)

A part with a filament slot already shows that slot's colour and finish (`ViewportPanel.tsx`). Missing: choosing the filament where the colour is chosen, also in the Cookie Cutter tab, and for stamp, cutter and handle separately.

- The colour card of a part offers "My filaments" first (from the W-22 library), then free colours. Choosing a filament sets both look and print settings.
- Translucent, silk, matte, glow and multi-colour spools show their kind, not only a flat hex.
- One line of honesty: a screen colour is the maker's published value; light and layer height change the real print.

Done when: the same filament gives the same colour in the list, in 3D and in the 3MF, checked by a test.

## 2. Best way to lay a part on the plate, and supports (W-24)

One button, "Get ready to print", asks **what matters most**:

| Choice | What it optimises | Also asks |
|---|---|---|
| No support | Only positions that print without support; if none exists, says so and shows where it fails | - |
| Least support | Smallest support volume and contact on visible faces, then height | Faces to keep clean (optional) |
| Strongest | Layers run along the force, not across it, because prints split most easily between layers | Where it is held and where it is pulled or pressed: click two faces, or pick "hook", "bracket", "handle", "stands on it" |

How: candidate positions come from the part's own flat faces and its convex hull. Each is scored on overhang area, support volume, contact with the plate, risk of tipping, height, and for "strongest" the angle between layers and force. The best three are shown as small pictures with a plain reason. Choosing one is a single undo step.

Supports, in two steps:
1. **Slicer supports**: the 3MF carries support on or off, tree or normal, angle and filament, plus painted areas where support must or must not go.
2. **Built-in supports**: thin break-away ribs and pillars as real parts, for places where slicer supports do badly. Gap and contact size come from measured test prints, not from guesses.

Limits: this is geometry, not a strength calculation. The app says "stronger this way up", never a load in kilograms. Cookie sets keep the positions from CURRENT_STANDARD.md and are left out.

Done when: on a set of reference parts the result is never worse in support volume than the start position, exported files slice in Bambu Studio with the chosen support, and the score agrees with the slicer's own support weight.

## 3. Split a part and join it again (W-25)

### Where to cut
- **By hand**: a plane to drag and turn, several planes, and exact numbers. The pieces pull apart slightly as a preview.
- **Fit my printer**: the fewest cuts so that every piece fits the chosen plate, placed at narrow or flat places and away from fine detail.
- **With AI**: "split this horse into body, neck and head, and four legs". The assistant (through MCP, as the owner uses it) sees pictures from several sides and the cross-section sizes, and answers with named cuts only. The app makes the cuts, checks every piece and shows them; the owner can drag a cut before accepting. The AI never edits geometry itself.

### How pieces join
| Joint | Good for |
|---|---|
| Round pegs and holes | Most cuts; two or more stop turning |
| Dovetail | Pieces that slide together and must not pull apart |
| Flat or square peg | Small cuts such as legs, where one peg must also stop turning |
| Magnets | Pieces taken apart often |
| Plain face | Glue only |

The app proposes joint, size and place from the area of the cut, keeps them inside the wall, gives each joint a different size or place where pieces could be swapped, and numbers the pieces inside the joint. The gap is set per printer and filament and comes with a small test piece. Until a size has been printed and measured it is labelled "not tested".

### Two kinds of model
- **Made in Charm Studio**: cut exactly with OCCT as an undoable `planeCut` feature (design in docs/research/LAYERLING_INVESTIGATION.md, section 8.2). The original stays editable and both pieces follow.
- **Imported model (STL, 3MF)**: a horse is usually this. It needs mesh import first, and mesh cutting with Manifold (Apache-2.0). Lead decision 2026-12-15: Manifold returns for imported meshes only. A mesh is never turned into, or labelled, exact geometry.

### Reuse
Layerling (AGPL-3.0-only, credit as in THIRD_PARTY_LICENSES), commit 84ab646b, `apps/web/src/lib`: `splitFit.ts` (cuts to fit a plate), `splitConnectors.ts` (dowels, plugs, lips, dovetails, magnets), `dovetailGeometry.ts`, `layFlat.ts`, `overhang.ts`. Take planning and arithmetic; its cut result is a mesh, so for our own parts the geometry stays OCCT.

Done when: pieces are closed solids, their volumes add up to the original within tolerance, joints do not collide when assembled and keep their gap, every piece fits the plate, and a saved project reopens the same.

### Owner requirements for the 3D Splitter (2026-12-19)

The owner showed two cartoon figures as examples: a four-legged figure with a large bulb on its back, and a standing figure with a belly patch, a tail with a flame, an open mouth and big eyes. **The goal (owner): save filament, print faster, and avoid support.** These were the owner's own models, used as examples only; they and their likenesses never go into the repository or its tests, which use figures we model ourselves.

Wanted, all in the 3D Splitter:

| # | Feature | What it means |
|---|---|---|
| S1 | **Repair** | As now (Make it whole again), plus repair offered right after opening. |
| S2 | **Enhance** | Smooth a faceted or low-detail model: finer triangles and a smooth surface, keeping sharp edges, small details and colours. |
| S3 | **One click: split at joints** | Built in CX-34. |
| S4 | **One click: split by colour** | Built in CX-34. |
| S5 | **Automatic split, no AI needed** (owner, 2026-12-19: "If the split requirement that I asked can be done without AI, that would be ideal") | One click plans the whole model from its shape and colours alone, for any kind of object, not only figures: joints and colour areas; small round parts get plugs; long patches are split in two with rectangles; ends that stick out are hollowed and get a peg; things that belong together stay one part; each part gets the way up that needs no support. The plan is a list that can be changed, and one press runs it. It is judged on filament, then print time, then support, against printing in one piece, and a split that does not pay is left out. A model without colours falls back to joints and shape, and says so. The assistant (MCP) is an optional extra that uses the same steps; nothing depends on it. |
| S6 | **Clean seams** | Once split, the edges are smooth and the parts mate back into a tight seam that can be seen from outside. |
| S7 | **Fill what was hidden** | A part that was attached to another gets its hidden side filled, and so does the part it came off. Example: the bulb gets a whole underside, and the back under it is made whole. |
| S8 | **Connectors that are also supports** | Every split part gets a connector. It also holds the part up while printing, so the part prints with no support: an eye gets a plug almost as large as the eye; a belly patch gets rectangles built into it; a tail end gets a peg. Connectors are loose, not tight, to forgive printing errors. The visible seam stays tight. |
| S9 | **Several objects as one part** | For example the white claws of one paw stay together: one cut on the back of the paw. Exists already as choosing several objects. |
| S10 | **One area in two pieces** | For example a belly patch split into the main belly and the strip that runs on to the tail, joined by the built-in rectangles. |
| S11 | **Hollow a split part** | For example the tail flame, hollowed, with a peg at the end of the tail. Hollow and pegs exist; they must work on a part that was split off. |
| S12 | **Whole features** | For example the whole mouth with the tongue, as one part. |

**Status (2026-12-19, CX-35, in review):**
- S6, S7: built in the 3D Splitter as **Fill and connect after splitting**, on by default for Split off, Split at joints and Split by colour. The rest is made whole where the object sat and the object gives up exactly that, so the seam outside meets; an object that lies in the surface, such as a painted eye, is left as cut and the app says so.
- S8: built. Automatic gives a tapered seat to what lies in the surface, such as an eye (CX-40, 2026-12-21: walls at 45 degrees from its edge, then a plug or a flat end, printed face up), a plug to a small round object that stands out, rectangles along a long flat one and a peg to an end; Plug, Rectangles, Peg or None can be chosen instead, one choice for the whole split (to change one part: undo and split again). The gap is the one under Pegs (0.15 mm by default). The hole is always deeper than the connector by the end gap (0.4 mm by default, never less than the side gap), so the fit is loose all round and meant to be glued; nothing grips. Each part in the list says its connector and the app's estimate of the support it needs standing on it. Rectangles and pegs leave a little estimated support on some shapes, and so can a plug. Connector sizes are NOT TESTED in print.
- S2 (CX-36, in review): built as **Enhance** in the 3D Splitter: finer triangles and a smooth surface for the selected part, sharp edges, cut faces and colours kept, refused over 1,500,000 triangles. One step.
- CX-45d: **Make lighter** in the 3D Splitter (since CX-62 the button Simplify in Get your model ready): fewer triangles for the whole model before any cut, once. Surface and colour edges move 0.02 mm at most, as measured; colours and sharp edges kept; refused unless sound. That 0.02 mm does not show in a print is an estimate.
- S10 (CX-36, in review): built as **Divide in two** under Cut straight: a line drawn across a part cuts it straight in, the smaller piece gets the chosen connector across the new face. One step. Fit not print-tested.
- S11: Hollow and Pegs work on a part that was split off (unit tested on a tail end); not yet checked in the browser.

Done when, on our own test figures:
- every part is a closed solid;
- the parts, put back together, show no gap wider than the connector gap at the visible seam;
- every part has a way up that needs no support;
- the slicer's print time and filament for all parts together are both lower than for the figure printed whole with support.

Connector sizes start from the peg values in `splitterDefaults.pegs` (0.15 mm gap). They are labelled NOT TESTED until printed and measured.

Order: S7 and S8 together (clean split: fill, connector, way up), then S2 and S10, then S5 using all of them.

## 4. Order

| Step | Work | Needs |
|---|---|---|
| W-23 | Filament as the colour choice | W-22, W-16c |
| W-25a | Exact cut by hand, undoable | redesign landed |
| W-25b | Pegs and dovetails, test piece for the gap | W-25a |
| W-25c | Fit my printer | W-25a |
| W-24a | Orientation with the three choices | redesign landed |
| W-24b | Slicer supports in the 3MF | W-24a, W-22 |
| W-26 | Open STL, OBJ, 3MF, STEP and GLB, with colours and print settings (steps a to e in the roadmap); cut meshes | Manifold |
| W-25d | AI cuts | W-25a, W-26 for imported models |
| W-24c | Built-in supports | test prints |
