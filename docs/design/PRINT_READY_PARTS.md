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
