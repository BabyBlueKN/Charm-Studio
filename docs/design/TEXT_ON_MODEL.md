# Text on a model (3D Editor)

Letters on the surface of any part of the 3D Editor: its own solids and opened STL, 3MF, OBJ and GLB models. Raised or sunken, in the colour of the part or in one of its own. Cookie stamps have their own text tools and standard; this does not touch them, and refuses parts of a cookie set.

## For the person

**Text on model** in the tools, a click on the place, and type. The panel at the right has words, font, size, raised or sunken, height or depth, turn, spacing, straight or arc, colour and delete. In the view the text is dragged over the surface, and two round handles size and turn it. A click on a text (or its button under the properties of the part) opens it again. Enter puts a new text in the middle of the view, Escape is done, Delete takes the open text away.

Letters come in as the font draws them. Lines thinner than the nozzle prints give a warning with a button; nothing is thickened without it.

## Drawings

The same panel puts a drawing there instead of words: a shape of the library, or an SVG or picture file through the picture import with its checks (nothing is thickened). Place, turn, size (its height), raised or sunken, depth and colour work as for text, and so does everything below. In the model it is a text with `drawing`, its name; of its `text` only the size counts.

## The model

`MeshNode.positions`, `indices` and `paint` hold the part **with** its letters, so display, export, painting and the splitter need to know nothing about text. Beside them `MeshNode.texts` (packages/document/src/modelText.ts; schema: `CURRENT_SCHEMA_VERSION` in packages/document/src/project.ts):

- `list`: the texts. Each has an id, the text settings (`TextSpec`), its outlines, `point` and `normal` in the part's own coordinates, `turnDeg`, `raised`, `depthMm`, `colour` (null: that of the part) and `mirrored`.
- `plain`: what is needed to get the part without letters back: the points and triangles the letters replaced, the number of colours before them, a check sum, and `was`: for a solid of the editor, the solid itself.
- `stretched`: the part was resized unevenly, and its letters have to be made again in their own shape.

`plainMesh(node)` gives the part without letters, or null when something else changed the triangles since (a repair, a cut). Then the old letters are simply part of the model, and new text can go on top. `putTexts` and `takeTextsOff` are the only writers. Files without text are written with the schema they had before, so older versions still open them. A text in the colour of the part takes the one colour there is most of under it, so that a painted pleat does not run on over the letters.

For the space shared by editor and splitter: `texts` belongs to the triangles of its node. An object made from the same node carries it along unchanged. An object that keeps only the triangles loses nothing but the possibility to edit the words.

## How letters are made (packages/mesh/src/textOn*.ts)

The usual way joins or subtracts no solid; only tight pleats need one (step 6). The outlines are cut into the skin itself, the skin inside them is moved out or in, and walls are put between. A closed model stays closed, a model with open places keeps exactly those, and everything outside the letters stays as it is, colours too.

1. **Flat map** (`textOnMap`). The surface round the point is laid out flat. Large triangles are unfolded exactly (flat, cylinder, cone) and evened out where they cannot be. Fine meshes are walked over from the point (the published discrete exponential map, Schmidt, Grimm and Wyvill 2006), then relaxed as rigidly as possible.
2. **Evened skin** (`textOnEven`). Text projected straight on a pleated skirt sinks in half its letters. So where the skin is rougher than 0.12 mm the letters follow a copy of it that is smoothed at about half a letter: raised ones stand the full height over the highest fold near them, sunken ones go the full depth under the lowest. The walls go down to the real skin, so nothing floats or opens. The line is laid level over its whole length, whichever way the fold that was clicked faces. Where the skin within 1 mm of the letters has no folds, only that part is laid flat, so an edge of the model further out does not bend the text.
3. **Cut** (`textOnCut`). Outlines are cut into the triangles under them, letter faces are moved, walls added, slivers turned.

4. **Best of a few** (`lay`). Which way the clicked fold faces decides how the map runs. When a letter leans over a fold, or there is no room, the letters are laid once more from how the evened skin faces on the whole, and the straightest is taken.
5. **Judged when finished** (`judge`). The new triangles of all texts together are tested against everything round them; a small body or hollow that lies whole within a letter is looked for too. What is left behind a sunken floor is measured exactly, from triangle to triangle (`textOnWalls`): there is no spacing between places looked at, so a wall that is thinnest at the corner or edge of a letter is found, and so is a floor that just touches the back. How wide the triangles are does not matter: ones too narrow to tell which way the surface looks are taken together until they are wide enough (`facings`). Raised letters must not touch anything else either, also not with the middle of a face (`touches`). Judging the wall as it was before is not enough: two texts from both sides can meet in it.
6. **Letters as a solid** (`textOnSolid`), only where the sides would pass through each other or the skin at their foot (`tangled`), which happens in tight pleats. The letters are then made as a closed body along the evened skin, from 0.2 mm under the deepest fold to their face (sunken: from 0.2 mm over the highest fold to the floor), and Manifold joins it to the model or takes it out. The faces of the letters must come out whole and nothing of the other end may show, otherwise the text is refused. Triangles that were not touched keep their number, new ones know which triangle of the model they lie on, so colours and painting carry over as usual. This needs a closed model.

It stops, says why and keeps the last good state when the surface ends or folds back under the text (`no-room`), bends too sharply (`sharp`), a sunken text comes out at the other side or cuts into anything (`through`), less than 0.8 mm would be left behind it (`thin`), raised letters would run into something in front of them or lie against it (`hits`), or the letters cannot be made without crossing themselves, step 6 included (`tangled`). It warns about letters out of shape on very round places, letters very close to something beside them, a rim thinner than 0.8 mm between a sunken letter and an edge of the model, whether a side runs along that edge or a corner points at it (`edge`; not said for the pleats a text stands in), a wall thinner than 0.8 mm between two sunken letters or between the arms of one, or an island in one in which no circle of 0.8 mm fits (`between`; the tip of the skin inside a "v" gets thin in every letter and does not count), a letter that hangs over a fold which turns under itself (`fold`), a line or a gap of a drawing narrower than 0.002 mm, which is left out (`lost`), and thin lines.

No crossing is let be, however small, and there is no allowance for the size of the model: `crossings` on the finished triangles decides. Rounding to the seven digits of a file can push a side a millionth of a millimetre through the skin it stands on. Then the new corners there are moved by as little as that until nothing crosses (`settle`), and all crossings are counted again after every round; when that does not work, it is a crossing like any other. A letter that touches something else is never put right this way.

All numbers are in `modelTextDefaults` (packages/defaults).

## Quick and exact

A worker (apps/web/src/text/onModel.worker.ts) keeps the part read, so a model of a million triangles is not sent again for every letter. While a text is dragged the letters move along at once as one stiff piece, and the wrapped ones follow when the worker has them. New words are there at once as flat letters over the place, until the wrapped ones are ready. After a pause of 0.45 s the part itself changes, as one undo step.

Work on the part takes a while, and the design can change meanwhile (apps/web/src/state/modelText.ts, `make`). Undo, redo and another design raise `turn`: what was planned before that is dropped. Everything a text is made from (triangles, painting, colours, other texts) is compared just before writing; when it changed, the text is made again on the part as it is then. Moving the part changes nothing. Looking at the open text, a click on the view and the change of each text are jobs of their own (`Job`, `begin`): a newer one of the same kind takes the place of the one before, closing a text lets go of its preview and of clicks, never of the save of another, and another design lets go of all. What nobody waits for any more is given 8 s; when the worker is still at it then, it is stopped, and what is still wanted is asked again (`watch`). A change that could not be put on and whose text is closed goes into a list (`unsaved`), one for each text of each part, with how that text was in the design at the time. A quiet note in the view names it, with **Open it again** and **Leave it**; nothing opens or selects itself. A newer change, Undo or removal of that text, the part gone or another design takes it out of the list, so an older change never lies over a newer one. The even skin has at most 60,000 points.

## Resizing, painting

A resize in all directions takes the letters along, as long as every value of the text is still one that can be saved. Otherwise the letters are made again in their own size, as part of the same undo step, or of one of their own when something else was done since. The solid of the editor in `was` is resized too, so deleting the text gives it back in its new size; a solid that cannot have that size (a round tube stretched to one side) comes back as its triangles. When the triangles were changed after the text, a resize lets go of the texts instead of trusting the old ones again, and new texts on such a part no longer know the solid of the editor: deleting them must not take the change back.

The size that is typed in is the size of the part with its raised letters. A block of 10 mm with letters of 1 mm on it that is to be 22 mm high becomes a block of 21 (`bareFactors`). On a round or slanted side only the finished part tells how large it is; there the worker measures it and corrects the model under the letters until it is right to 0.002 mm (`inSize`).

A text without a colour of its own takes the colour that is most under its outlines, whatever its height or depth.

Painting from a 3MF (colour, support, seam, fuzzy skin) stays round the letters: what is left of a painted triangle gets the painting it had there (apps/web/src/export/marksOnText.ts), exact to 0.1 mm where a border runs through it. The letters themselves have none.

## Limits

- Nothing has been printed yet: heights and least lines are start values.
- One text sits on one connected piece of surface. It does not go over a sharp edge or from a body to a sleeve.
- A solid of the editor with text on it changes as an opened model does; its own sizes come back when the text is taken off.
- Only for parts that are not in a group, not holes and not locked.
