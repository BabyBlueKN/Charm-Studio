## Changelog

### Snap to edges: the line follows the pointer, and a second edge can be taken

While dots are put round a part, a thin line shows where the next one would lead before it is there. Where another edge lies right beside the line and is as good, that stretch is amber and the other edge is shown in blue: a click on it, or its button, takes it, as one step to undo. A stretch that goes to and fro, so that the cut would come out ragged, is amber too, also after the loop is closed.

## Test results

### CURVE-SEAM-2, 2026-12-29

- On made-up sheets with two equal edges, 2.5 and 3 mm apart, the second one is found; with one edge, or a clearly weaker second one, none is shown. After it is taken the line stays on it.
- What was chosen stays: with edges 1.2 to 1.7 mm apart and the chosen one 0.82 to 0.9 times as strong, the open and the closed line lie within 0.3 mm of it. On strips 1.2 to 2.6 mm wide, drawn along one side and back along the other, the second edge belongs to the side it lies beside.
- Round the end of a strip 1.5 mm wide whose border runs through the middle of the triangles, the line cut off the last 7 to 15 mm. Strips of 12 widths from 1.2 to 3 mm, in squares of 0.1, 0.2 and 0.25 mm, dots 7 and 11 mm apart: 12 of 72 were wrong by about 0.7 mm, now none is off by more than 0.3 mm; the other 60 are as before.
- A border like a saw is told as ragged over its length only; a gentle wave is not.
- Browser test on a made-up post with a dark band, in both themes: line to the pointer, amber stretch, click on the blue line, undo, the same by the button, axe without findings.
