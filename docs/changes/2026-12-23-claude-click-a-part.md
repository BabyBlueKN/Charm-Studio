## Changelog

### 2026-12-23 - Click a part, Draw around it, Straight cut: three tools with the whole window (CX-56 c, d, e, CX-45c)

- **Four buttons beside the model** in the 3D Splitter: Split it for me, Click a part, Draw around it and Straight cut, each with its name, and a picture and one sentence when pointed at.
- **The six view buttons are large and have their names:** Front, Back, Left, Right, Top, Bottom under a picture of the model that fills it (60 px, 44 px on small windows).
- **A tool has the whole window** and three steps: choose, check the cut, done. One small panel, one main button that says what happens next, six pictures of the model to look at it from another side. Escape goes one step back and asks only when three or more clicks or dots would be lost. Enter goes on. Undo and Redo take back one click, one moved dot, one choice of connector or one cut at a time.
- **Click a part:** what a click would take lights up under the pointer. A click takes it, more clicks add, Leave out (or Shift) takes away, and each click can be taken back by itself. What was found can also be chosen by its name. A click on the body itself says that it cannot come off, and offers to draw a line instead.
- **Draw around it:** put dots around a part and click the first one to close the line.
- **Check the cut:** before anything is cut, the cut face and its connector are seen through the model. The line can still be moved, with dots to drag, add and take away. Peg, round pin, taper or none, on the part or on the body, with sliders that show the change while you drag. One line says how much support the part needs. Where the line cannot be cut, it says why and marks the dots in the way, and offers a flat cut there instead.
- **A line that turns back on itself** where the skin is steep, as at an armpit, is cut. It was refused before.
- **Then on with the next:** the new part has its name ready to change, and Take off another starts again on the rest.
- **Splits kept before come out exactly as they were.** A cut made with a taper along a line, or with none, is kept as a new kind of step. Versions from before say that they cannot open it.

### 2026-12-24 - Six sides at the bottom right of the 3D Splitter

- **Six small pictures of the model** at the bottom right show it from the front, the back, the left, the right, the top and the bottom. A click looks from there, and so do the keys 1 to 6. All of the model is in view then. While a cut is checked, the cut stays in the middle.
- **The bar with Together and Apart folds in two** on a narrow window: its slider had shrunk to a dot.

### 2026-12-24 - The cutting tools are exact in size, and say what is in the way before the cut

- **The gap you set is the gap you get, all round.** Between the wall of a plug and the wall of its hole it is 0.150 mm where 0.15 is asked, also where the cut face rises and falls. There it was 0.13 to 0.24 mm before.
- **A peg or a pin is shown where it will be.** On a line that is not flat, the flat face behind it is now the one that is cut. Before, it was a guess that lay up to 3.5 mm beside it at its edge.
- **What is in the way is said before you press Cut.** The cut is tried as soon as the check stands still. A part that is joined to the body beside its line says so there, with the dots in the way marked and "Cut flat here instead" beside it. Cut is then there at once, as the parts are made already.
- **No film, and no half cut.** A piece thinner than 0.4 mm is refused as too thin to print. A line that does not go all the way round something thin is refused: before, only a layer of 0.6 mm came off and the rest stayed, without a word.
- **A connector that has no room says so.** A peg, a pin or a taper that does not fit on a small flat cut was shown all the same, or as a bare face without a word, and the cut then made a joint without it. Chosen by the app it now gives way to None, with "Too small for a connector: glue it on." Chosen by you it says so and waits for another choice.
- **A peg you choose on a line that is not flat is there at once.** It is shown about where it will be while "Checking the cut…" stands, and moves to its exact place once the cut is tried. Cut waits for that.
- **A click at the very edge of the model says that it missed.** Before, nothing happened.
- **A flat cut follows the skin exactly.** It has no small step beside the line any more, and the head of a figure with 394,000 triangles, refused before, is cut.

### 2026-12-24 - The cutting tools with clean seams, and two things that stayed silent

- **Merged with clean seams:** a cut of the splitting tools is kept with the newest way of putting seams right (13), like every other cut. The cut that is tried before Cut is made with the same numbers, so Cut still takes what was tried. A split kept before opens as it was.
- **Why Cut waits is beside the button.** What is in the way of a cut stood under the sliders, out of sight in a small window. Now it stands right above the button. The line for a connector without room is shorter: "A peg has no room here. Choose another connector, or None."
- **The best way up is found after all** when it was asked for while connectors were being placed that then found no room. Nothing began the search afterwards, and the line said "Looking for the best way up for it…" for ever.
- A model closed while a peg chosen by hand is still checked leaves nothing behind in the tool.
- Draw dots: a click on a dot that was just let go chooses it, also on a slow computer; before, a second dot could land on top of it.

## Test results

### 2026-12-23 - The splitting tools (CX-56 c, d, e)

- Measured by real clicks on two private figures of 184,000 and 394,000 triangles, on the computer in use, with other work going on: what lies under the pointer lights up after 0.08 to 0.12 s, a click has coloured its part after 0.03 to 0.25 s (asked for: 0.3 s). The cut face with its connector is seen after 0.4 to 1.5 s on the smaller figure and 1.3 to 1.7 s on the larger (asked for: 2 s), but the tail of the larger takes 2.3 s. The cut itself takes 2 to 6 s and 9 to 17 s. A model is looked over once first, 7 to 14 s, by itself as soon as it is open.
- On both: an arm, a leg, the tail and an eye were clicked, checked, cut and taken back one by one, and a claw on the one that has claws (a toe of the other is no part of its own: the whole leg lights up). The tail of the larger figure is refused along its own line, because it is joined to the body beside it as well, and comes off with the button for a flat cut. Then four and five parts one after the other, kept, and opened again as the same parts.
- New tests: six of the tools with the real workers (what the check shows lies on the cut parts to 0.02 mm; undo and redo; opened again byte for byte, also when the default sizes have changed since), one of the new kind of step, one of the engine with a line that turns back on itself, and eight in the browser, with axe, the size of what is touched and no scrolling in both themes, at 1440 x 900 and 1024 x 768, with letters at 200 % and in Verdana.
- Not tested: a print. How well a taper along a line fits is not known until one is printed. A real touch screen and a real screen reader were not used.

### 2026-12-24 - Six sides at the bottom right of the 3D Splitter

- One new test in the browser, also in Verdana: every side by click and by key at the distance that shows all of the model, a number typed in a field stays a number, the cut stays as near while it is checked, axe, and nothing over anything else in the four steps of the side panel and in a tool, at 1440 x 900, 1024 x 768 and 768 x 1024 and at what 125 % leaves of the first two.
- With the shorter side panel merged in: 373 unit tests of the 3D view, the 3D Splitter, its engine parts, shortcuts and lessons passed (3 skipped, they are run by hand). In the browser all 53 tests of the 3D Splitter passed, and those of cutting along a colour, joints, magnets, making a model ready, supports, checking parts, the Print tab, lessons, small windows and workspaces. Four tests failed at first because the new buttons and pictures lie over the view: they looked for a colour in the small pictures, or clicked where the tools now are. They look at the model only and click beside the tools now, and passed.
- Not looked at: the six pictures on a figure of 400,000 triangles, and how long they take there.

### 2026-12-24 - Exact sizes of the cutting tools

- Measured on made-up bodies with known sizes, square to the wall of the plug: the gap is 0.1500 mm for 0.15 on level, slanted (27 degrees) and rising faces (before: 0.129 to 0.24 where the face rises and falls by 3 mm), 0.0500 for 0.05 at 15 degrees (before: 0.022 to 0.075), 0.3000 for 0.3 without taper. The end of the plug to the floor of its hole: 0.4000. Shown against cut: 0.0000014 mm at most. Model minus the two parts minus the room between them: 0.0001 mm3 at most.
- The flat face for a peg behind a line that is not flat, shown against cut: 0.000 mm on a made-up post and on an arm of each of two private figures of 150 mm (before: its edge up to 1.7 mm beside it on the post, 0.1 to 3.5 mm on the figures; its middle up to 1 mm). On the body the floor of the recess is shown, 0.4 mm lower. The peg that is made stands on the shown face, 0.06 mm from its middle.
- Known and left: along a line that is not flat the part takes a lip of 0.1 mm with it where the skin of the rest stands level or rises beside the line, up to 0.6 mm high (0.6 to 32 mm2 on the figures). A flat cut has none.
- Tried on purpose, on made-up bodies: a line that crosses itself, runs over the mouths of a hole, round a fin of 0.5 mm, over an earlier cut and its plug, a hair under the end of a post, half a line, a line with every point twice, with a point that is no number, off the model, on a level face, round a pimple of 1 mm. Two gave a wrong result without a word and are refused now (the film and the layer of a thin wall). The others are cut with parts that add up, or refused in words.
- New tests: the gap on three kinds of face, a flat cut along a slit of 0.012 mm, the lip, a thin wall with a line that misses its edges, the edge of the floor and the lid of a cut with a flat floor; in the app with its real workers: the tried cut gives the same bytes as one made anew, a ring cut once and a film are refused before anything is cut, the model opened again in the middle, the made peg on the face it was shown on.
- A connector without room, on made-up bodies: a peg of 3 mm on a rod of 2.6 mm was shown and then made as a joint without a peg; now None by itself, and said when chosen by hand. New tests in the app and for the picture of the joint (`fits`).
- In Chrome on two private figures of 150 mm (184,000 and 394,000 triangles), one worker, with other suites running on the same computer:
  - Click a part, from the click on Check to the cut shown: 0.6 to 1.6 s on the smaller figure (five parts), 1.3 to 1.9 s on the larger (five parts). The target is 2 s.
  - The cut tried after that, while Cut can be pressed already: 1.6 to 4.7 s and 2.7 to 10.6 s. Cut after it: 0.5 to 1.0 s and 1.6 to 2.9 s.
  - The tail of the larger figure along its own line: refused at the check, 2.7 s after it was shown, with "Cut flat here instead" beside it; the flat cut was tried and made. The tail is joined to the body beside that line, so a cut along it cannot free it. Five parts were taken off each figure by name, one after the other, and the model opened again with the same parts.
  - A peg chosen by hand on a line that is not flat: shown after 0.24 s on both, exact after 12.8 and 19.5 s (that is the cut itself, which Cut then takes in under a second). The face shown meanwhile lay 0.02 and 0.29 mm beside the exact one at its middle; after that the face shown is the tool's face to 0.0000 mm.
  - The six views: each answered within 0.06 to 0.12 s on both figures, no task longer than 50 ms; after a cut the longest task was 0.19 s.
  - 96 clicks in a grid over the smaller figure from the front and from behind: every click on the model took a part by its name (head, arm, mouth, belly, leg, tail tip) or said that it is the body itself; the 66 beside the model did nothing, as in the rest of the 3D view.
- Not tested: a print. No fit is proven. The grid of clicks on the larger figure, the smallest islands and the new lines of text with wide letters were tried after the merge: see below.

### 2026-12-24 - After the merge with clean seams (cleanup 13, peg layout 7, the Print page)

Measured again after the merge, on the cut parts, on two private figures of 150 mm (184,000 and 394,000 triangles) unless it says otherwise. Nothing was printed: no fit is proven.

- **Kept before, the same after:** three splits of the made-up figure of the tests, made by the tools before the merge (a taper along a line, a peg behind a line that is not flat, no connector) and opened with the merged code: the saved files are the same, byte for byte. Their seams are put right as they were (12), new cuts with 13.
- **The parts that are kept are the parts that were measured:** on six cuts (a head, an arm, an eye and a claw of the smaller figure; an arm and an eye of the larger) every corner of the kept parts lies on the measured ones and back, 0.00 mm, with the same number of triangles and the same volume to 0.001 mm3.
- **Gap of the plug** on those, square to its wall: 0.1500 mm for 0.15 asked (smallest, middle and largest of 216 to 298 faces each). End of the plug to the floor of its hole: 0.4000 mm. Seen from the hole, 2 to 12 slivers at its mouth, 0.001 to 0.008 mm2 together, lie nearer; they are no wall.
- **The flat face for a peg behind a line that is not flat,** shown against the kept parts: 0.0000 mm at its edge and off its plane, on the part and on the body, on a made-up post and on an arm and a head of the smaller figure and an arm and a leg of the larger. The cut made after it was tried takes 0.5 to 1.3 s, where the trial took 7 to 15 s without a screen.
- **In Chrome,** one worker, other programs running on the same computer. From the click on Check to the cut shown: 0.4 to 1.5 s on the smaller figure and 0.9 to 1.7 s on the larger (five parts each; the target is 2 s). The cut tried after that: 0.9 to 6.1 s and 2.6 to 7.8 s. Cut after it: 0.6 to 1.7 s and 1.3 to 2.1 s. The tail of the larger figure is refused 2.6 s after it is shown, and cut flat instead. Five parts were taken off each figure by name, one after the other; opened again, the same parts are there (30 and 51 s).
- **Every named part of the smaller figure** through the tool: 15 of 17 were cut; the belly and the mouth were refused with what helps beside it.
- **96 clicks in a grid over the larger figure,** from the front and from behind: 40 took a part (head, eye, mouth, arm, belly, leg, tail, or the shell as an area without a name), one at the very edge said that it missed the model, and the 55 beside the model did nothing. An answer came within 0.07 to 0.13 s.
- **The smallest islands:** a click on the highlight or on the iris of an eye takes the whole eye, on both figures (five clicks).
- **The new lines of text** in Verdana, at 768, 1024 and 1440 px wide and at what 125 % leaves of 1024, 1280 and 1440 px: "Checking the cut…" is one line over the model. "Too small for a connector: glue it on." is one line. The line for a connector without room took four lines and lay under the sliders: at 819 x 614 it was out of sight, with Cut dimmed and no reason to see. Now it is two lines above the button at every size. What 125 % leaves of 768 px is the phone page, which has no splitting tools.
- **The search for the best way up:** a new test asks for it while connectors are placed that then find no room. Before the fix nothing was worked out in 120 s; with it the test passes, and the 12 tests there were pass too.
- New test: a model closed while a peg chosen by hand is still checked, at once and when the peg is shown. It passed before the change beside it as well, in this test without separate workers.
- Seen and left: from below, the grid of the plate is drawn over the model.
- Draw dots, a click right after a drag: failed once on GitHub (`model-split.spec.ts`). Repeated in `dots.test.ts` with the search for the place held back: without the fix there are six dots, with it five and the moved one is chosen.
