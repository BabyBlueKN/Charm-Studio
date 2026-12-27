## Changelog

### 2026-12-26: The Print tab does more by itself

- **Two printers:** a figure in parts can be shared over two printers, so that both are ready at about the same time and few colours are needed on both. One click moves a part. Each printer gets a file of its own, both saved with one button, and the plates of both are shown with their names.
- **What goes where:** for each plate, which slot of the AMS or the outside roll holds which colour, from the own filaments. On an X2D the colour that saves the most flushing hangs outside.
- **Will it hold on the plate?** The height of every part is measured against the width it stands on, through the middle of its weight, also while it is only half printed. Compact blocks are left alone. It is said once, by the button that saves. One button adds a brim, or a joined foot where a brim is not enough. The limits come from one real print that failed, and careful guesses.
- **Our own support** under hidden faces of figure parts, with a joined foot and a brim, chosen for each part or for all. Where a face that shows has to be touched, the support only touches it, by itself, also when parts are printed one after another. A test piece can be saved from the same place.
- **Layers follow the shape:** thinner on gentle slopes, thicker on steep walls, with the time it takes.
- **Lines under the part:** how close the support's top lines lie, for a smoother face.
- **Learned from a real print:** the tab warns of a colour in thin stripes or spots, which may print with holes and blobs, and advises parts of their own. Our own support is not offered for small pieces that can lie flat, and it says so where a small piece is hard to free from support.
- **One job for everything:** room on the plate and for the print head, the prime tower, the list of layers, the picture, the figures and the file now all count the parts with their supports, feet, brims, posts and purge pieces. What would reach over the edge of the plate is no longer saved; in an opened file it is said.
- **Never joined without asking:** where our support should only touch a part but cannot, the tab names the part and asks how to hold it.
- **Show it:** the warning about a part that may come off has a button that brings the part and its plate, near and marked. With several, each press goes to the next; the only part on a plate is marked too, and where the browser shows no 3D there is no such button. What was said once about joined support ends when the support, the cut or the way it holds changes.
- **Opened files:** a part that would start in the air is named before the file is saved, as one below the plate was already.
- **Less to scroll:** the list of slots is near the top, details of support are closed, and "Before you print" is closed once it was read.
- **Fixed:** the layer view showed wrong colours when a plate did not start with filament 1.
- All of this is a choice, apart from the list and the check. None of it has been proven by a print yet. Cookie designs keep their settings.

## Test results

### 2026-12-26: The Print tab does more by itself

- **In the G-code of Bambu Studio 02.09.02.65**, the piece with lettered blocks, 8 necks on a slope: with necks as before a line runs through from part to support in 32 of 32 layers; where the support only touches, in 0 of 32, printed together and one after another, at 0.5 and at 0.25 mm. Also 0 on the round underside of a ball and on one real leaning part, in both orders.
- **Layers that follow the shape** on one real part: 215 layers worked out here, 215 sliced, at most 0.017 mm apart; 51 minutes in place of 33.
- **A real figure part that had come off the plate** (about 100 mm² for 21 mm of height): with our support it stands on 314 mm² in one piece. Sliced, not printed.
- **Cookie sets** (`tools/bambu/check-cookie-set.ts`, 4 files): every value as before; the two open decisions on first-layer speed are the known ones.
- **The new warnings** on the parts of one real figure: the part whose stripes came out badly is named, the large plain ones are not. Flat small pieces have 0.4 or more of their outline on one plane, all others 0.1 or less.
- **An independent review** named 11 faults. Five were shown first by a failing test (`packages/bambu3mf/test/finalJob.test.ts`), the others from the code; all are fixed.
- **The plate check** on the parts of real figures: the thin arms that came off have 3.0 (height against width), a block of 10 × 12 × 20 mm has 2. Named from 2.5 on.
- **A second review** found 8 of the 11 fixed; the other three are fixed too. Two have tests that fail without the fix (`apps/web/src/split/inkChoice.test.ts`, `apps/web/src/printing/onPlate.test.ts`), the third moved numbers to the defaults. A part below the plate was already named, and such a file is not saved (measured).
- **Not tested:** any print of what is new here.
