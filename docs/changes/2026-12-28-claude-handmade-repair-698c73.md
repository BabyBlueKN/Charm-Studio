## Changelog

### Get your model ready: colors go up to their groove

- "Fix colors" and "Do it all for me" bring a line between two colors into the groove beside it, straight and even: a lace, a stripe of a sleeve, a slit. A line on flat skin, near an eye, over the rim of a lip or on both sides of a groove stays where it is.
- A stripe keeps its width: where only one of its edges has a groove, both stay as they are. An edge that goes along several colors, as a skirt along a shoe, moves as one line and leaves no wedge; where a longer piece of it would lie in no groove, each stretch is looked at by itself.
- A small patch keeps its own shade: a pink sole no longer takes the red of a dress.
- A line that is even but lies beside its groove is something to do, too: the list no longer says there is nothing to fix.
- An iris keeps its color. A green one between black and white was taken for a blend of the two and came out nearly black or brown.
- Beside a line in a groove the blur of the picture is cleaned away up to 0.6 mm, so the edge is one clean line and no longer ragged. On flat skin, as round a cheek, and near an eye it stays.
- Where laying the lines would fold the skin over by a hair, only that line stays as it was, and if that does not help no line is laid, but the colors are cleaned. Before, the whole model could lose its color step for one such place.
- No line is moved into a groove on protected skin, and the soft edge of a picture lends its in-between color to nothing, however wide it is.
- Steps saved before come out as they were.

### Touch up colours: a list of the places that look wrong

- "Find wrong colours" names patches, smudges and colours that run over a groove onto the part beside them, worst first. A click on one shows it on the model, two dots show its colour now and after, and Fix puts that one place right. Undo takes it back. Nothing is changed before Fix is pressed. Places nobody can see are not named.
- Fix changes just the skin that is lit up, in the very color of the second dot.
- After every change the list is checked: a place that was painted by hand is gone from it, so an old Fix cannot go over it. Look again searches once more.
- Leave keeps a place as it is, and it is not named again on this model until it is closed.
- It is still a guess: a painted detail can be named, and a wrong place can be missed.

### Get your model ready: Even out wide surfaces

- New button for a skirt or a back that is a little wavy. A slider sets how much, the model changes while it is dragged, Before and After compare, and Keep it makes one step to undo. It moves the surface by at most 0.2 mm.
- The slider is one number for the graphics card, however large the model is. Before, each step took over a tenth of a second at half a million points.
- Folds, hems, the face, protected places, thin and round things, and colors that are mostly folds (hair, lace) stay. One deep dent is not evened out: Brush the shape is for that.
- Face and hair are found by their colors. On a model of one color they may move too, and the page says so.

### Touch up colours: small crossed ribbons

- Patch, Brush and Stripe work on ribbons 1 to 2 mm wide that cross each other. One click cleans one ribbon up to the bottom of its groove, also where it goes under another. A brush stroke along its middle paints it to its edge, also with a brush wider than the ribbon.
- Patch no longer wipes away a whole lacing: a click on one of its ribbons cleans that ribbon. With a colour chosen it is still the whole patch that takes it. A smudge that lies over some short strands is no lacing: Patch takes it off, as before.
- Where most of a ribbon is covered by the colour of the cloth, it still takes its own colour when at least 40 % of it shows. Steps saved before come out as they were.

## Test results

### 2026-12-28, colors in their grooves

- New tests: a color that stops 0.9 mm short of its groove goes up to it and is straight to 0.3 mm; flat skin, an eye, a stripe over a groove and a rim beside a third color stay; green between black and white stays; older steps are read as they were. Compared on close-ups of private figures, not on prints.
- A soft edge of 0.5 to 2.4 mm between black and orange, on three sizes of triangles: nothing is repainted in a mix of the two.
- New tests `metBeside.test.ts`: a place where a change made the surface pass through itself is found, also between points that were all there before. One private figure had lost its whole color step to one fold of 0.004 mm; it now keeps all 93 lines.

### 2026-12-29, after the reviews

- Each of these failed before its fix: a stripe of 1.5 to 3.5 mm with a groove at one edge keeps its width to 15 %; a line beside its groove is counted; Fix changes the named triangles and no others; a place painted by hand is off the list, also when the change is undone meanwhile; nothing of a model stays when it is closed while Keep runs; a line that always folds is not laid; no wedge of 0.6 to 2.4 mm; bare skin beside a strap, past the end of the groove, stays skin; a pink sole of 1.2 to 1.8 mm stays pink.
- The slider of Even out sends one number for each step and moves no point on the page (test). Not timed again on a large model.

### 2026-12-28, finder of wrong colours

- New unit tests `faults.test.ts`: a patch is named and gone once fixed; the worse one comes first; what runs over a groove is taken off without the colour beyond; not named: shades, pairs, large areas, a pupil, a button in its groove, skin of a hollow inside. Each named place of seven private figures was fixed and looked at in close-ups; most were right, some were not.

### 2026-12-28, wide surfaces made even

- New tests: waves lose at least 65 % of their height; a nose and a groove stay to 0.05 mm; protected skin, thin things and a half with strands do not move at all; the same twice; in the app the slider, Keep it, opening the design again and Undo. On six private figures 2,900 to 8,900 mm2 of cloth moved, at most 0.10 to 0.19 mm, in 8 to 23 s each on a busy computer; hair, face and hands did not move in the pictures from the front and the back. The change is small to the eye. Not printed.

### 2026-12-28, colours on small crossed ribbons

- New tests on two crossed ribbons of 1.1 mm, painted 0.35 mm beside where they are: Stripe, Patch and Brush leave over 99 % of the ribbon in its own colour, and the cloth and the other ribbon as they were. On the lacing of a private figure six clicks or six strokes gave six clean ribbons, 0.2 to 3 s each. A stray of the ribbon's colour out on the cloth still needs Brush.
- A round smudge over strands of 4, 6, 10 and 30 mm, in the middle: one click with Patch takes it off and fills no strand.
