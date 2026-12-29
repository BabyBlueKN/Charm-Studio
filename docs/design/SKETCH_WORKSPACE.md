# Drawing a shape: the sketch workspace

Design of 2026-12-23 (W-63), accepted by the lead the same day: one drawing place, no fourth workspace. Section 1 is the window as it was before slice 1. What is built stands in section 4.

**Recommendation: no fourth workspace.** Make one full-window drawing place, opened from the Cookie Cutter ("Draw a shape", next to "Use a picture") and from the 3D Editor. It ends in a cookie cutter or a solid. Start with a small repair of today's window: a drawing can no longer be lost, and the words are plain.

## 1. What exists now

Tried in Chrome on 2026-12-23 at 1366 × 768, 1280 × 640, 1024 × 640 and on a phone size, as someone who wants a small house. Where a line was only read in the code, it says so.

**From nothing to a solid:** 3D Editor → Sketch → Draw a shape → five clicks for the corners → a sixth on the first corner → Add to plate. That is ten clicks, and the solid is right (45 × 32 × 10 mm after one size was typed). Snapping, lines that stay level, and the solver work well. The engine is good; the window around it is made for engineers.

**Where a beginner gets stuck, worst first**

| # | What happens | Why it hurts |
|---|---|---|
| 1 | Escape, a click beside the window, or × closes it and **the drawing is gone**, without a question. Opened again, it is empty | The hint on screen says "Esc ends the line". Pressed once too often, it ends the drawing |
| 2 | **No undo.** Ctrl+Z does nothing and there is no button | FRIENDLY_UI rule 8: undo always works |
| 3 | **A drawing cannot become a cookie cutter.** The solid has no such choice in its menu, and the Cookie Cutter offers shape, picture, photo and name, but not drawing | It is what this person came for |
| 4 | A shape that is not closed looks finished. The line under it is green: "1 open line · 8 degrees of freedom left". Only Add to plate says "The sketch has no closed shape yet", not where, and with no button to close it | The most likely first mistake |
| 5 | A size takes five steps: Select, click the line, Distance, find the new field at the bottom of a list, type. In a low window that list has to be scrolled to | Nobody finds it without help |
| 6 | Fifteen rule buttons are always in view, all grey at first: Coincident, Tangent, Point on circle… Two lines need Shift, which only a hint says | More than twice the seven choices of rule 6 |
| 7 | Words: Extrude, Revolve, Draft, Construction, constraint, degrees of freedom. An empty page says "Empty · fully constrained" in green | None is a baker's word |
| 8 | Only points can be dragged. Dragging a line does nothing, and a whole shape cannot be moved | Everywhere else in the app things are dragged |
| 9 | Arc asks for the centre, the start and the end, and always goes one way round | People know where a curve starts and ends, not where its centre is |
| 10 | Typing 45 for a 30 mm line moved both ends outward by 7.5 mm | Surprising; one end should stay |
| 11 | The drawing is small: 772 × 330 px of a 1366 × 768 window, 240 px high at 1024 × 640, and the grid does not fill it. The wheel zooms; there is no way to slide the picture (code) | |
| 12 | Drawing needs a mouse. Keys only end a line and delete (code) | Rule: every screen works by keyboard |

On a phone the finished part can be looked at and saved; the page says to change it on a computer.

## 2. Is a separate workspace worth it?

| | A fourth workspace | One drawing place, opened from two sides |
|---|---|---|
| Finding it | A fourth name at the top that says nothing about cookies | "Draw a shape" where a cookie is started, and Sketch among the shapes of the 3D Editor |
| What a tab holds | A flat drawing that is not yet anything to print: a new kind of design to save, open and explain | Nothing new. A drawing is a step on the way to a cookie or a part |
| After drawing | Carry the result over to another workspace | One button, and the result is where it is needed |
| Room to draw | The whole window | The whole window as well |
| Many drawings at once, drawings that depend on each other | Possible | Not possible, and this person does not need it |
| Work | The slices below **plus** tabs, files, recovery, start page and settings for a fourth workspace | The slices below |

**The drawing place is better for this person.** They do not want a sketch; they want a cookie or a part. A workspace pays for people who keep many related drawings, and that is engineering. Handles already works this way: a place inside a workspace that fills the window and has a way back (W-61).

What we give up: a drawing cannot be kept half done as a file of its own. Slice 4 keeps an unfinished drawing with its design tab, which covers "I will go on later" in the same browser. If the owner ever keeps several drawings open, this place can become a workspace without being drawn again.

## 3. The screen

Opened from the Cookie Cutter:

```
┌───────────────────────────────────────────────────────────────────────────────────┐
│ Cookie Cutter  3D Editor  3D Splitter                          ↶ Undo  ↷ Redo   ⚙ │
├───────────────────────────────────────────────────────────────────────────────────┤
│ ‹ Back    Draw your cookie                                     − ▭ Show all  +    │
├──────────┬──────────────────────────────────────────────────┬─────────────────────┤
│ ↖ Change │                                                  │ YOUR SHAPES         │
│ ╱ Line   │                      ╱╲                          │ ▣ Shape 1           │
│ ◠ Curve  │                   ╱      ╲                       │ ○ Circle            │
│ ▭ Box    │                ╱            ╲                    │─────────────────────│
│ ◯ Circle │               │              │  20               │ Shape 1             │
│ ♡ Ready- │               │              │                   │ Wide   [ 45   mm ]  │
│   made   │               └──────────────┘                   │ High   [ 32   mm ]  │
│          │                    [45 mm]  ← type here          │ Keep proportions ☑  │
│ ▸ More   │     ┌────────────────────────────────────┐       │                     │
│          │     │ Same length as…   Keep level   ⋯   │       │ ▸ More              │
│          │     └────────────────────────────────────┘       │                     │
├──────────┴──────────────────────────────────────────────────┴─────────────────────┤
│ ✓ The shape is closed.                Make it a solid    [ Make my cookie cutter ]│
└───────────────────────────────────────────────────────────────────────────────────┘
```

**Tools, left.** Six with their names: Change, Line, Curve, Box, Circle, Ready-made. Ready-made are the simple shapes the app already has, put down as lines that can be changed; the first shape need not be drawn from nothing. Under More, closed: helper line (does not become part of the shape), round a corner, lining up, delete. The page opens with Line on and one sentence in the middle, "Click to put down corners. Click the first one again to finish.", which goes away with the first click.

**Objects, right.** Shapes, not lines and points: one row for each closed shape, and "Not closed yet" in amber for an open one. Pointing at a row lights it up. Under the list are the sizes of the chosen shape, as everywhere else (W-61). With nothing chosen: the size of the whole drawing.

**Drawing**
- While a line is drawn its length follows the pointer. Typing digits then sets the length in that direction, Enter puts the corner down.
- The first corner grows when the pointer is near it. When a shape is left open, the bottom line says "Not closed yet" with the button **Close the shape**, and the two loose ends are marked.
- Curve: click the start, click the end, then pull the middle. A straight line can be bent the same way.
- With Change, everything can be dragged: a corner, a line, a whole shape from its inside. The space bar or the right mouse button slides the picture, the wheel zooms.

**Sizes.** Click a line and its size stands on it as a field, ready to type: one click instead of four. A size that was typed stays on the drawing in blue and is kept; one that is only measured is grey. The left or lower end stays where it is, the other one moves. Wide and High on the right scale the whole shape, typed sizes with it.

**Rules, offered and never asked for.** When something is chosen, a small bar under it offers at most three things that make sense, and the rest under ⋯. No Shift is needed: "Same length as…" waits for a click on the other line. A rule in use shows as a small sign on the line; click it to take it off. Straight lines stay level by themselves, as today.

| Today | On the screen | Offered for |
|---|---|---|
| Equal | Same length as… / Same size as… | a line / a circle |
| Horizontal, vertical | Keep level / Keep upright | a line nearly so |
| Perpendicular | Square corner | a corner near 90° |
| Parallel | Side by side with… | a line |
| Fixed | Pin it here | a point |
| Tangent | Smooth join | a corner of a line and a curve |
| Radius | Size across (typed as the diameter) | a circle |
| Angle | Angle (typed on the corner) | a corner, under ⋯ |
| Coincident | nothing: drop one point on another | |
| Point on line, on circle; distance across, distance up | under ⋯ | |
| Construction | Helper line | More |
| Degrees of freedom | not shown; under More: "Some parts can still move" | |
| Extrude, depth | Make it a solid, How high | |
| Revolve | Spin it round | More |
| Draft, symmetric | Slanted sides, Up and down | More |

A rule that does not fit changes nothing and says why: "That does not go with the 45 mm you typed", with the button **Let go of 45 mm**. The solver already lists the rules it could not meet; the newest typed size among them is the one to offer.

**What it becomes.** Two buttons, and the main one follows from where the person came: "Make my cookie cutter" from the Cookie Cutter, "Make it a solid" from the 3D Editor. Both wait until a shape is closed and say why.
- *Cookie cutter:* goes to the page for a ready shape, with its picture, cookie size and main button. The line that was drawn is the edge of the cookie. Exact sizes are therefore not needed for a cookie: its size is chosen at the end.
- *Solid:* asks How high (10 mm), then shows it in the 3D Editor, chosen. "Change the drawing" in its properties comes back here, and the main button is then "Save the changes".

**Undo.** Undo and Redo in the top bar and Ctrl+Z / Ctrl+Y act on the drawing while it is open, one step for each click or drag. Afterwards the whole drawing is one step of the design. Back never loses anything. Only "Start again" throws a drawing away, and it can be undone.

**Keyboard.** L, C, B, O choose Line, Curve, Box, Circle; V is Change. Tab goes from point to point and line to line, the arrows move by 1 mm (Shift: 10), Enter opens the size, Delete removes. Escape ends the line, then lets go of the choice, and never closes the page. Box, Circle and Ready-made put a shape in the middle with Enter, so a drawing can be made without a mouse. The keys go in the shortcut list and can be changed there.

**Small windows.** Below 900 px the right column becomes a button, "Shapes and sizes". In a low window the tools take two columns before they scroll; the drawing keeps at least half the height. A tablet draws with a finger or a pen: two fingers slide and zoom, and a point can be taken from 20 px away.

**Phone.** No drawing. Exact corners under a finger on a small screen make a bad cookie. The phone keeps shape, picture and name; a drawing made on the computer can be looked at and saved there, as now.

## 4. Order of work

Sizes are rough, in changed lines with tests. After each slice the app is better by itself, and any of them can be the last.

| | What the person gets | Files | Tests | Size |
|---|---|---|---|---|
| **1** (built) | **Nothing gets lost, and plain words**, in today's window. A click beside it does nothing; Escape never closes a page with a drawing on it; Cancel and × ask when something would be lost. Undo and redo. "Not closed yet" with **Close the shape**. The fifteen rules and their list under a closed More | `sketch/SketchDialog.tsx`, `sketch/SketchCanvas.tsx`, new `sketch/drawingHistory.ts`, `visual.css`; new `closeChain` in `packages/sketch/src/edit.ts` | Unit: history, closing one and several open lines. Browser, as a first-time user: draw, Escape, undo, close, solid. `advanced`, `snapping` and `tabs` specs open More first | 350 |
| **2** (built) | **Draw a cookie**: "Draw a shape" on the start page of the Cookie Cutter and in Create, "Make my cookie cutter" at the end | `sketch/SketchDialog.tsx`, `ui/Welcome.tsx`, `ui/CookieStudio.tsx`, `state/app.ts`; `packages/kernel/src/occt/sizing.ts`, `client.ts`, `worker.ts` (the shape page's sizing, for any outline) | Unit: a drawn heart and a drawn circle give the same set as the ready ones; a shape too narrow for its rim is refused, one too narrow for its handle is explained, in plain words. Browser: drawing to finished set | 450 |
| **3** (built) | **Sizes on the drawing**: click a line and type; type while drawing; Wide and High; one end stays | `SketchCanvas.tsx`, new `sketch/SizeOnLine.tsx`; new `packages/sketch/src/size.ts` (which end stays, scaling, the size in the way); the solver is unchanged | Unit: scaling keeps rules and typed sizes; the end that stays, stays. Browser: 30 to 45 in one click and one number | 400 |
| **4** (built) | **The whole window**: the screen of section 3, with shapes on the right, dragging lines and shapes, sliding the picture, an unfinished drawing kept with its tab | new `sketch/DrawPage.tsx`, `sketch/ShapeList.tsx`, `state/drawings.ts`; `SketchCanvas.tsx`, `state/tabs.ts`, `state/pages.ts`, `App.tsx`; new `packages/sketch/src/shapes.ts` and `move.ts` | Browser: both themes, 1024 × 640 and 900 px wide, leave and come back, accessibility | 700 |
| **5** (built) | **Rules offered** in the small bar, with signs on the lines and a way out of a clash | new `packages/sketch/src/suggest.ts`, new `sketch/OfferBar.tsx`, `SketchCanvas.tsx` | Unit: what is offered for each choice, never more than three, never one that is already so. Browser: same length in two clicks | 500 |
| **6** (built) | **Curves and ready-made shapes**: pull a line into a curve, round a corner, start from a heart; shapes inside the cookie are pressed by the stamp | new `packages/sketch/src/corners.ts`, `bend.ts`, `readyMade.ts`; `SketchCanvas.tsx`, new `sketch/ReadyShapes.tsx`, `sketch/cookieOutline.ts`, `CookieStudio.tsx`; `packages/kernel/src/occt/sizing.ts` | Unit: a bent line goes through its three points, a rounded corner stays smooth. Browser: a heart with a line in it | 500 |
| **7** (built) | Keyboard drawing and fingers on a tablet | `SketchCanvas.tsx`, `state/shortcutRegistry.ts` | Browser: a box with a size and a cutter from it, without a mouse; touch events | 300 |

Slice 1 comes first because it is small, touches no geometry, and ends the three things that make a beginner give up: a lost drawing, no way back, and a shape that is open without saying so. Slice 2 brings the most for cookies and needs nothing from 3 to 7.

**Watch out for**
- *Slice 1:* undo must also step back the line being drawn. The next click looks up the last corner, and it would be missing.
- *Slice 2, the way through the picture page is the wrong one.* Tried with a house as an SVG file: the drawing becomes the picture pressed by the stamp, and the cutter runs round it at a distance with round corners. The page for ready shapes uses the outline itself as the edge of the cookie. That it takes any drawn outline was tried on 2026-12-23 with a house, a heart, a circle and awkward shapes: it does, and a drawn circle and heart give the same set as the ready ones. Several separate shapes and a shape too narrow for the rim are stopped; widening for the handle, a shortened point, a thin neck and thin dough are said.
- *Changing the drawing later (built 2026-12-23, schema 29).* Slice 2 shipped without it. Now the stamp keeps the drawing it came from, with sizes and rules, and a short mark of the outlines made from it. Change the drawing (beside the picture, and in the right-click menu) opens it in the same page. Use this drawing makes the outlines again for the longest side the stamp has now and puts them in as one undo step; name, colours, handle, lock and settings stay. A size typed on the drawing therefore sets proportions, not the size of the cookie, and the page says that the cookie keeps its size. When the outlines no longer fit the mark, a question comes before the drawing: it brings back the shape and the lines as drawn. Changes begun and left are kept with the tab, like any drawing. Another picture put into the stamp takes the drawing away. Cookies drawn before this have no drawing to open.
- *Slice 3, as built:* closing a shape ends the Line tool and goes to Change, so the next click on a line opens its size; undoing the closing line goes on drawing. With Line, Box or Circle chosen a click on a line opens its size too, as long as no shape is begun (Alt+click draws there). Line still starts in the exact middle of a line, where the ring shows it, and Curve anywhere, because its middle can lie on a line. A shape with a circle or curve always keeps its proportions. In the cookie drawing Wide and High are left out. A size that already follows from others is not kept twice. Until slice 4 a chosen shape is one set of connected lines; a hole in it is a shape of its own.
- *Slice 4, as built:* a drawing belongs to the tab of its design and comes back with it. The browser keeps it beside the design (`localStorage`), not in it: no field in the saved file, so a file or another computer does not have it, and a reload keeps the drawing but not its undo steps. One tab can hold a drawing for a cookie, one for each surface a new part is begun on, and one for each part that is being changed. A design with only a drawing in it stays in the workspace where it was begun. Closing its tab asks. Escape closes the page only when nothing is drawn.
- *Slice 4, a shape and its holes:* they are one row, are dragged from the inside and get Wide and High together. A hole can still be dragged from its own inside, and sized after a click on one of its lines. A circle is moved by its line, not made larger. A pinned shape stays, and the page says so.
- *Slice 4, left from section 3:* Ready-made comes with slice 6. Delete and Line up stand under the tools instead of under More. The cookie drawing leaves out Wide and High as before, and its button goes on to the size, so it says "Next: choose the size".
- *Slice 6, before slice 5* (lead's decision: it gives more for cookies). *Bending:* the dot in the middle of the chosen line, or of the one under the pointer, bends it; elsewhere the line is moved. A level or upright line keeps that for its ends. Rules a curve cannot keep are taken away, and that is said. A curve with a typed size does not bend and offers to let go of the size.
- *Slice 6, round corners:* the sharp corner stays in the drawing as a point on both lines, so sizes typed to it keep their meaning and 0 brings it back. The rounding is a curve with a radius rule and smooth joins; after each change it is worked out exactly from the corner. No new field in the saved file. A size or a pull that leaves no room for a rounding is refused.
- *Slice 6, ready-made:* heart, star, flower, cloud, egg, oval, fluted circle, hexagon, plaque and gingerbread person, each within 0.1 mm of the library at 65 mm, with 6 to 36 lines and curves. Square and circle are the Box and Circle tools; a rounded square is a box with round corners. Left out: moon and sun (about 27 and 58 curves for the outline) and the other pictures of the library, which are traced.
- *Slice 6, inside a cookie:* closed shapes are pressed whole, one inside another is left standing, lines are pressed as wide as the rim (1.2 mm). They keep the distance of the rim to the edge (4 mm); nearer parts are left out, and that is said. Thin lines and gaps are treated as those of a picture. No change of the file or of a manufacturing value.
- *Slice 5, as built:* choose a second thing with Shift or with the + in the field of the first, and the bar offers up to three rules. Each offer has been solved before it is shown, so none is so already, clashes with what holds, or squeezes the shape flat. The bar stands under what is chosen, or above it when there is no room. A mirror image is offered for two leaning lines that meet or face each other. Signs stand on the inner side of a line, only while it is chosen or pointed at; a click on one takes the rule away. When a rule or size cannot be, the message names the newest typed size in the way, else the newest rule, with one button to let go of it. A whole shape chosen by its inside or its row gets no offers.
- *Slice 7, as built:* the arrow keys move a cross by one step of the grid, ten with Shift, and Enter does what a click does there. With something chosen the arrows move that; held down they are one step of undo. Next goes from line to line and corner to corner, so nothing has to be aimed at. Bending has a number too: 0 is straight, below 0 goes inwards. The letters are in the list of shortcuts and can be changed there. *Fingers:* points, lines and handles are taken from 20 px away, and what stands beside a line moves out of that room. One stroke draws a box, a circle or a line; two fingers slide and zoom, and what the first of them had begun is dropped. A tap counts when the finger is lifted, because the browser sends no click for a tap soon after another touch. The narrow (phone) layout is as it was.
- *Several corners* chosen together move together with the arrow keys (2026-12-28), or not at all when a rule holds one of them.
- *Pencil, as built (2026-12-28):* `packages/sketch/src/pencil.ts` averages the trembling away, keeps corners sharper than 50 degrees, makes a straight stretch one line and the rest pairs of arcs that meet without a kink. They are ordinary lines and curves: no new kind of thing in the solver, the solid engine or the saved file, which is why it could be built after all (section 5 had left it out). A gap within 24 px, or a tenth of the length, is closed, and no more than that is taken off where a line goes past its start, so the stem of a 6 stays. A stretch that hardly bends is a line: the middle of its curve would lie further out than a drawing may hold. An end near a loose end joins it. Sizes are in screen pixels, so zooming in draws finer. The pencil stays chosen after a shape, for eyes and a smile. Known: a corner of such a line that is dragged afterwards can get a kink, because there is no rule for a smooth join of two curves.
- *Seen before the click, as built (2026-12-28):* a word beside the pointer says what it lands on (On this corner, Middle of the line, Joins this line, Level, Upright, Lines up, Closes the shape), with the size of a box or circle so far. The first corner of an open line stands out and grows when the click would close it.
- *Curve (2026-12-28)* is now drawn as section 3 says: start, end, then its middle.
- *A picture to trace, as built (2026-12-28):* chosen, dropped or pasted, it lies under the lines and is moved, resized by a corner, made fainter, hidden or taken away, each with undo. It is no part of the design or the saved file. The browser keeps it with the unfinished drawing, at most 1400 px long; once the cookie or solid is made it is gone. When there is no room, the lines are kept and the picture is not. Not in the windows for Blend shapes and Follow a path.
- *Slice 6, left for later:* a smooth join of two curves as a rule of its own (there is none in the file).
- Existing sketches, "Edit sketch", drawing on a side of a part, Blend shapes and Follow a path use the same drawing area. They must open unchanged after every slice.
- The new words go into the word list of [FRIENDLY_UI](FRIENDLY_UI.md) with slice 1, for this screen only.

## 5. Left out

- A fourth workspace, and drawings as files of their own.
- Free curves (splines) as a kind of their own: they would change the solver, the solid engine and the saved file. The pencil makes lines and arcs instead.
- Trim, extend, copies in a row, tables of sizes, formulas, drawings that depend on each other, printed drawings with dimensions.
- Sketches on several planes in one place. "Sketch on it" on a side of a part stays.
- New ways to make solids. Blend shapes and Follow a path keep their windows until slice 4, then use the same drawing area.
- Drawing on a phone.
- Anything that says a drawn cutter is ready to print. The checks and limits are those of every other cutter.
