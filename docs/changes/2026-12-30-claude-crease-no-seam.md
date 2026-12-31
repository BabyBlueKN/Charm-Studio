## Changelog

### 2026-12-30 No warning about a seam where there is none

- 3D Splitter, the check after a cut: it could tell "The cut strayed 14.47 mm from the line in several places" of a part that was cut right along its line, and "Show me" pointed at smooth skin. It counted tiny creases in the skin, closed with a sliver of cut face, as seam. Where a cut makes only a little new seam, as hair does that was already cut free from the face, a few of them were more than 5 % of it. Such a ring no longer counts: it closes by itself, lies off the line all round, is shorter than what is told of a seam (`cutCheck.runMm`, 3 mm) and is on one part only. A seam has two sides, so a small part that was cut beside its line keeps its warning. No new number, and no cut changes.

## Test results

### 2026-12-30 No warning about a seam where there is none

- `cutCheck.test.ts`, 17 of 17, two of them new: six creases beside a seam change nothing of what is told, held against areas and against a drawn line (red without this change); a button of 0.5 mm cut 1 mm beside its line is still told (red without the condition that the ring is on one part only).
- 36 saved cuts of one real figure, three runs of 12: two warnings go, both false ("14.47 mm" and "9.65 mm in several places", where the true seam lies within 0.2 mm of its line). The 9 others stay with the same words and numbers. Patches on the wrong part, missing skin, loose pieces and the longest stretch from 3 mm on are the same in all 36. The check takes about 3 % longer.
- The other lines that a cut round a shell is tried along are chosen by the longest stretch from 3 mm on. A ring that is left out now is always shorter, so no such choice changes. In the logs of the turtle-like figure every warning of the seam comes from such a stretch.
- NOT TESTED: no whole figure was cut again with this change, and the app was not opened with it. In the logs of cuts of five more figures only one further warning, 0.96 mm, is of the kind this can change; whether it goes or stays was not measured, as that cut was not saved whole.
