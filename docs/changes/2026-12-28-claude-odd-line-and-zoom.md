## Changelog

### Lines round odd shapes, and zooming that stays quick
- Draw around it: a line with a small ring in it, as when two dots lie almost on each other, is put right by itself instead of being refused.
- A line that winds round an edge and crosses itself seen straight on is cut in a slanted direction where the part comes off that way.
- Zooming and moving the view are as quick from close by as from far off, in the Splitter, the 3D Editor and the Print tab.
- When you leave a cut with dots or clicks still in it, the question stands in the middle of the window.

## Test results

### Lines round odd shapes, and zooming that stays quick (2026-12-28)
- A figure with a tail that comes out from under a shell: 42 versions of a line that doubles back were all refused before; all 42 now give a cut to look at. The last step, the cut itself, still fails on that tail for lines that go round its root under the shell: work goes on.
- Turning, moving and zooming: a right drag from close by moved the view 2.63 times too far before; the new browser test passes with the change and fails without it.
- Types and lint clean. Line tests 25/25, view tests 3/3, cut-along-a-line tests all passed, browser tests of the cutting tools and of the view 10/10.
- An independent review found seven faults, all put right before release, with tests: cuts saved before this change were refused (their sizes lack the new ones; they are read again and made as they were), zooming out stood nearly still when looking past a small model, several small rings together could take out much of a line, the place where a line crosses was marked elsewhere when the line ran the other way round, the small picture in the list showed only the two pieces just cut, dots begun on another part hid that part, and Backspace reached the tool behind the question whether to leave it.
