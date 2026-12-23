## Changelog

### 2026-12-23 - Every cut makes its own seams smooth and fixes the colour beside them (CX-60, cleanup 12)

- **The seam follows one even line.** Where a part comes off along an edge of colour, the cut no longer follows the small steps of the model's triangles. One line is laid as near to the edge of the colour as it can be, and never more than 0.8 mm from it. Real corners stay corners. The walls behind the seam are as even as the line.
- **The colour beside a seam is fixed.** A sliver of the other side's colour, up to 1.2 mm wide, takes the colour of its own side. A stripe or a spot that the cut runs through keeps its colour. So does skin that was chosen to come off but had to stay behind, such as the red inside of a lip, and a patch is changed whole or not at all.
- **It happens by itself, for every kind of cut:** Split it for me, a part chosen by clicks or with the brush, by colour, along a line you draw, straight, and divide. Where you draw the line or cut straight, the line stays where you put it and only the colour is fixed. The message after the cut says what was done, and one undo takes back both.
- **The seam under a belly is out of sight.** Where a belly's colour goes on under the body to the tail, the two parts now meet under the body, where the seam is not seen from the front, also not from 15° below.
- **The belly has the tapered seat of the eyes**, narrowing to a flat back it stands on to print, in place of a plug with straight walls. The strip under the tail has one too. At the end of the tail it stays flat, so that the body keeps the material its peg stands on.
- **A peg always comes with its hole.** A small peg that could not be turned with an edge down for printing had lost its hole in the other part.
- **Splits kept before come out exactly as they were.** New ones are kept with cleanup 12. A version from before says that it cannot open them.

## Test results

### 2026-12-23 - Smooth seams and fixed colours (CX-60, cleanup 12)

- New tests use made-up shapes with a jagged edge of colour, one cut of each kind, and two balls where a tiny triangle beside the even line had left a saved part open: a part is now a closed solid as it is saved, or the cut follows the triangles as before. Others hold a tail with a strip of colour under it: the strip leaves room for the peg, and the peg has its hole. Others hold the colours: skin the cut left behind, with and without a fold beside it, a patch that goes on across a cut, a sliver that takes the white right beside it and not the black further in, grey that is no tint of the other side, and a lent colour that is shown evenly.
- Skin of the wrong colour along the seams of two real figures: 240 mm² before and 49 mm² after; 399 mm² before and 12 mm² after. Of the 49 mm², 40 are the red and the teeth of the mouth, which stay on the body on purpose and look right there, 5 are a rest of the claws' white beside the claws, and 4 are left over. This counts slivers up to 1.2 mm wide; wider spots keep their colour, such as one of about 6 mm² beside each arm of the second figure.
- Measured against the original model, skin of a colour it should not have at the mouth of the first figure: 51 mm² in a first version of this change, which made the red inside of the lower lip orange, and 12 mm² now, all but 0.2 mm² of it blur along the lip.
- How much the seam turns, corners included: belly 154 before, 106 °/cm after; strip under the tail 176 before, 129 after; eyes 175 and 112 before, 88 and 75 after. The mouth went only from 238 to 229. The claws and the tip of the tail are cut where they were; only the colour beside them is fixed.
- Sliced in Bambu Studio with tree support: belly 11.7 g and 29 min before, 24.6 g and 50 min after, no support in either; strip 9.4 g with 2.22 g of support and 44 min before, 1.7 g with 0.05 g and 26 min after. The body was not sliced.
- In Chrome, from the click on Split it for me to the finished check: nothing found in the 9 and the 11 parts; the end of the tail has its peg of 3 mm, the shell its two round pins.
- Not tested: a real print, and how the parts fit in the hand.
