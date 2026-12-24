## Changelog

### 2026-12-23 - Click a part, Draw around it, Straight cut: three tools with the whole window (CX-56 c, d, e, CX-45c)

- **Four buttons beside the model** in the 3D Splitter: Split it for me, Click a part, Draw around it and Straight cut, each with its name, and a picture and one sentence when pointed at.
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
