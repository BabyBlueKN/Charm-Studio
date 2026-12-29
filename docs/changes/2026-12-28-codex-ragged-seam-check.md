## Changelog

### Check before printing highlights ragged seams and small pieces left by a cut

The split model worker follows the closed edges between skin and cut faces. It samples each edge at even distances and compares it with a moving average. At a figure span of 100 mm the window is 4 mm and the deviation threshold is 0.25 mm. Four alternating peaks close together can trigger a warning. The check skips evenly spaced turns of similar size.

A second warning marks a contrasting patch of skin beside a cut up to 2 mm² with less than one nozzle width of shared edges. A detached patch needs differently colored skin within 2 mm. Both warnings point to the part and suggest how to redo the cut. Neither changes the model, undo history or saved file.

What counts as another color is what a piece is printed in. As long as nothing was chosen about filaments, those are the colors on screen, with the cleaning after a cut. Once filaments were chosen, it is the filament of each color and what was painted by hand. Where each part is printed in one filament the check says nothing about colors. Patches so small that a saved project gives them the filament round them still count, since they show that the line of the cut left something behind. Choosing other filaments later drops the marks of such pieces and keeps the findings about shape.

A flat cut with a ragged edge gets its own advice: move the plane a little, or draw a line along the edge. The check tells a flat cut by its edge, which lies in one plane while the skin beside it does not. When nothing is found, the page names only what was looked at, so a file without colors is not said to be free of leftover colors.

The check gives way every 4,096 steps, so Stop works during a long seam. One seam gets at most 250,000 points. A longer one gets them further apart.

Short or regular chatter can go unnoticed. Uneven decoration can look ragged. Palette grouping can hide contrast, and intentional small accents can look like leftovers. Shared edge length estimates the attachment on the skin only.

## Test results

### Cut edges and contrasting patches

- Single-worker Vitest passed 11 mesh tests and 10 page wording and grouping tests. A plane cut on a synthetic extrusion located the ragged edge on both halves. Straight, round, cornered, pointed, scalloped and evenly toothed controls stayed clear.
- A synthetic prism with 300,000 triangles took 297.8 ms for palette construction and both seam checks in one run. This excludes image decoding and the existing parts checks.
- TypeScript and ESLint on the changed TypeScript files passed. The six browser tests of the check before printing passed, run by the lead.
- Written by Codex, read by the lead. On three private figures cut at the hairline the check named ten places on six parts; six were looked at up close: five are real rough spots, one could not be seen from the side it was looked at. No slicer or physical print.
- After an independent reading: a triangle with two equal corners no longer makes the walk along a seam go round forever; a detached patch is compared with all skin within 2 mm of any of its points, in any order of the triangles; skin made by a repair counts with the color it borrows. Seven tests for these and for the pauses fail on the version before and pass now.
- A synthetic part with 1,000,000 triangles and a winding seam of 50,000 edges took 725 ms in one run, with 1,965 pauses and at most 16 ms between two of them. This is the seam check alone, on a PC that was busy with other work.
- The worker's own code on a small block with a kite of another color: one piece named with the colors of the file and with two filaments, none with one filament for both colors, with the part painted by hand, or with one filament for each part.
- On the hairline cuts of three private figures the seam check names the same ten places on the same parts as before, none of them called a flat cut.
- On the made turtle of the browser test for our own supports the check names the seam beside the neck on the shell and on the body. Drawn out, the line doubles back there in spikes of about 1 mm, so the mark is right; that test now allows it and nothing else.
