# Text on a model (3D Editor)

Letters on the surface of any part of the 3D Editor: its own solids and opened STL, 3MF, OBJ and GLB models. Raised or sunken, in the colour of the part or in one of its own. Cookie stamps have their own text tools and standard; this does not touch them, and refuses parts of a cookie set.

## For the person

**Text on model** in the tools, a click on the place, and type. The panel at the right has words, font, size, raised or sunken, height or depth, turn, spacing, straight or arc, colour and delete. In the view the text is dragged over the surface, and two round handles size and turn it. A click on a text (or its button under the properties of the part) opens it again. Enter puts a new text in the middle of the view, Escape is done, Delete takes the open text away.

Letters come in as the font draws them. Lines thinner than the nozzle prints give a warning with a button; nothing is thickened without it.

## Drawings

The same panel puts a drawing there instead of words: a shape of the library, or an SVG or picture file through the picture import with its checks (nothing is thickened). Place, turn, size (its height), raised or sunken, depth and colour work as for text, and so does everything below. In the model it is a text with `drawing`, its name; of its `text` only the size counts.

## The model

`MeshNode.positions`, `indices` and `paint` hold the part **with** its letters, so display, export, painting and the splitter need to know nothing about text. Beside them `MeshNode.texts` (packages/document/src/modelText.ts, schema 30):

- `list`: the texts. Each has an id, the text settings (`TextSpec`), its outlines, `point` and `normal` in the part's own coordinates, `turnDeg`, `raised`, `depthMm`, `colour` (null: that of the part) and `mirrored`.
- `plain`: what is needed to get the part without letters back: the points and triangles the letters replaced, the number of colours before them, a check sum, and `was`: for a solid of the editor, the solid itself.
- `stretched`: the part was resized unevenly, and its letters have to be made again in their own shape.

`plainMesh(node)` gives the part without letters, or null when something else changed the triangles since (a repair, a cut). Then the old letters are simply part of the model, and new text can go on top. `putTexts` and `takeTextsOff` are the only writers. Files without text are written with the schema they had before, so older versions still open them. A text in the colour of the part takes the one colour there is most of under it, so that a painted pleat does not run on over the letters.

For the space shared by editor and splitter: `texts` belongs to the triangles of its node. An object made from the same node carries it along unchanged. An object that keeps only the triangles loses nothing but the possibility to edit the words.

## How letters are made (packages/mesh/src/textOn*.ts)

No solid is joined or subtracted. The outlines are cut into the skin itself, the skin inside them is moved out or in, and walls are put between. A closed model stays closed, a model with open places keeps exactly those, and everything outside the letters stays as it is, colours too.

1. **Flat map** (`textOnMap`). The surface round the point is laid out flat. Large triangles are unfolded exactly (flat, cylinder, cone) and evened out where they cannot be. Fine meshes are walked over from the point (the published discrete exponential map, Schmidt, Grimm and Wyvill 2006), then relaxed as rigidly as possible.
2. **Evened skin** (`textOnEven`). Text projected straight on a pleated skirt sinks in half its letters. So where the skin is rougher than 0.12 mm the letters follow a copy of it that is smoothed at about half a letter: raised ones stand the full height over the highest fold near them, sunken ones go the full depth under the lowest. The walls go down to the real skin, so nothing floats or opens. The line is laid level over its whole length, whichever way the fold that was clicked faces.
3. **Cut** (`textOnCut`). Outlines are cut into the triangles under them, letter faces are moved, walls added, slivers turned.

It stops, says why and keeps the last good state when the surface ends or folds back under the text (`no-room`), bends too sharply (`sharp`), or the text would come out at the other side (`through`). It warns about little left behind sunken text, letters out of shape on very round places, letters that touch something beside them, a letter that hangs over a fold which turns under itself (`fold`: its side reaches in there and is uneven), and thin lines.

All numbers are in `modelTextDefaults` (packages/defaults).

## Quick and exact

A worker (apps/web/src/text/onModel.worker.ts) keeps the part read, so a model of a million triangles is not sent again for every letter. While a text is dragged the letters move along at once as one stiff piece, and the wrapped ones follow when the worker has them. After a pause of 0.45 s the part itself changes, as one undo step.

## Limits

- Nothing has been printed yet: heights and least lines are start values.
- One text sits on one connected piece of surface. It does not go over a sharp edge or from a body to a sleeve.
- A solid of the editor with text on it changes as an opened model does; its own sizes come back when the text is taken off.
- Only for parts that are not in a group, not holes and not locked.
