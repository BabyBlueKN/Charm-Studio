## Changelog

### 2026-12-29 A cutter with a wall that is too thin is never saved

- **The finished cutter is measured.** On some outlines two sides of a cookie come so close together that the wall between them was only a few hundredths of a millimeter thick, and nothing was said. Now every finished cutter is measured on its own faces, at the cutting edge, at the foot of the walls and at the lip. A wall thinner than the cutting edge, or a slot narrower than 0.5 mm, longer than 1.5 mm, is an error on a set of the current standard and a warning on an older one. Pointed ends of inside corners stay as they are.
- **It is told where it is, and the set is not ready.** The panel says it in plain words and looks for a slightly larger cookie with which it works; the place is a red dot on the cutter in the 3D view. Save for printing, the Print page, the phone, STL and STEP all refuse the part and say why, also when it is inside a group.
- **Holes of letters no longer go through the plate of the stamp.** The standard fills openings in the plate. Holes drawn in the outline of a set of the current standard went through the plate; now only sets from before the standards keep them. A saved set of the current standard with such holes opens with a closed plate. The letters keep their holes in the raised picture.
- **A small piece that is left out is told.** When a small piece lies too close to a piece of another depth, nothing may be left of it. The stamp now says so, with the place.
- **Outlines that run over themselves are made clean.** An outline that is drawn twice made the picture a little larger. An outline that crosses itself is still raised everywhere it goes round, and is now told with the place.
- No size of the standard has changed. The two rules for places that are too tight stay as they are and still wait for the owner's yes.

## Test results

### 2026-12-29 A cutter with a wall that is too thin

- Tests that fail on the app from before: a wall of 0.02 mm gives no message and an STL file is made (2 of 2 fail there); five tests of the stamp (holes through the plate, a lost piece, an outline drawn twice, one that crosses itself).
- Walls and slots of 0.005 to 0.039 mm, straight and turned, are found on the finished faces with their place and length. A plain cookie, a notch, a slit with room for its walls, a corner between two round sides and the valley over a closed slot give no message.
- Browser test: the message in plain words, the save button off with the reason, and the button for a larger cookie, after which the set can be saved.
- Every ready-made shape and the test pictures at the size of a new cookie: no cutter with a wall or slot that is too thin (outer edge only).
- NOT TESTED in print. No file was sliced.
