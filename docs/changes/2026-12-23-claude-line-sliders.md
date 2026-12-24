## Changelog

### 2026-12-23 - Line thickness, smooth lines and hollow parts (W-66)

- **Line thickness shows how thick the chosen lines are, and sets that thickness.** It says "about" when the lines differ much, and it stays where it is put. Before, it always read 0 and every drag was added to the last. Now every change starts from the lines as they were, so going back gives the old lines exactly. No line gets thinner than 0.5 mm, and lines stop before they run into each other. A short sentence says so when some lines cannot follow.
- **Filled areas, such as eyes and dots, are no lines and keep their size.** Growing them with the lines would close the highlight in an eye.
- **New: Smooth lines, from 0 to 100 %.** It evens out the middle of a rough line and its thickness, so wobbles, lumps and thick line ends go, also on lines at their thinnest. Corners, places where lines meet, dots, eyes and lines that are even already stay as they are. No place gets rougher: a stretch where that would happen is evened less, or left alone. When there is nothing to even, a short sentence says so.
- **New: Inside, with As drawn, Filled and Hollow**, in place of "Fill in". Hollow leaves a line along the edge, and Line thickness then sets how thick that line is. A highlight inside goes with the filling, and comes back with As drawn. A part that is too small to be hollow says so.
- **The new lines are drawn over the stamp while you drag**, in 3D and in the picture. The stamp itself follows when you let go. Each drag is one step to undo, and so is a row of presses on the arrow keys.
- The same settings are in the properties of the pieces, in place of Thinner and Thicker. The box beside the pieces looks for a place where it does not cover the other pieces.
- The arrow keys now move the slider beside a number from every value; at some values, such as 0.8, they did nothing.
- After a file is opened again, the lines in it are the new start.

## Test results

### 2026-12-23 - Line thickness, smooth lines and hollow parts (W-66)

- Before, on the sample line drawing at 65 mm: 0.3 thicker and 0.3 thinner again left the lines at 0.73 mm in place of 0.80 mm, with 39 mm² of the picture different.
- Now, on two versions of that drawing, a photographed picture and two ready-made hearts: there and back gives the same points every time. No piece and no hole is lost at the thinnest and the thickest setting, at 50 and 100 % smooth, or with both together.
- The usual line of the drawing goes from 0.80 mm to 1.09 mm when 1.1 mm is asked for, and to 0.55 mm at the thinnest.
- One step of a drag, from the move to the new lines on screen, in Chrome on a computer that also did other work: about 40 to 95 ms (Line thickness about 40, Smooth lines 60 to 94). The first step of a drag takes 120 to 220 ms.
- The first look at the lines of a detailed picture took 5 to 11 seconds on that computer, and the sliders say "Measuring…" until then. After letting go the 3D stamp followed in 2 to 9 seconds.
- New tests: `lines.test.ts`, `lineMarks.test.ts`, and in the browser `viewport-edit.spec.ts` (dragging, undo, arrow keys, hollow).
- Smooth lines is measured by how much the outlines turn per mm. On a rough seam cut out of a photographed picture, on its outer line, 50 % takes out more than 40 % of the turning and 100 % more than 55 %; on a made-up lumpy line 100 % takes out more than 60 %. Nowhere does an outline turn clearly more than before, except where a line end is made round. Pieces and holes stay the same.
- On a clean line drawing Smooth lines changes little: mostly line ends that were thicker than their line.
- Smooth lines leaves lumps on small rings, such as buttons, and where lines meet. The lines drawn while dragging skip the checks, so a few spots can differ from the result.
- Not tested: a print, a real finger on a touch screen, Firefox and Safari. In very small insides, such as buttons of 2 mm, thicker lines get slightly uneven edges.
