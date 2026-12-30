# One 3D workspace: "3D Imagine"

The name of the joined tab is "3D Imagine" for now (owner, 2026-12-28). It may change, so it stands in one place in the code. Below, "3D Editor" is the tab as it was.

Owner, 2026-12-28: "The 3D editor UI probably needs a redesign, to combine splitting and painting, maybe splitting options stay in a separate tile and painting stay in a separate tile, I would leave it up to you to design new UI, just make sure it is intuitive and have some design ideas from AiMia, such as when splitting a part, every else stay hidden. I also like their dark theme color compared to ours". And: Cookie Cutter stays a tab of its own, with its tools. Roadmap: W-82.

Ideas only from Aimia: none of its code, pictures, clips, icons or wording.

## The screen

- **One workspace for everything** (owner, 2026-12-28: "How about combining all into 1, as they all shared the same 3D workspace, basically combining cookie cutters and printing tab"). There are no tabs for Cookie Cutter, 3D Editor, 3D Splitter and Print any more. The 3D view, the six views, the parts list and Undo are the same everywhere; what changes is the tiles on the left, and they follow the design:
  - **A cookie cutter** has its own steps, as they are in the Cookie Cutter tab today, and Print.
  - **A 3D model** has Prepare, Edit, Split, Paint, Join, and Print. No cookie tools here (owner, the same day).
  - **New** asks which of the two it is; a file that is opened decides it by itself.
- **Print is the last tile of both.** The plates take the place of the model in the same view. A plate can also take parts of other designs that are open: the owner prints the parts of several figures by color on one plate.
- **Inventory** is no 3D work and stays a page of its own, reached from the top.
- **Five tiles on the left, in the order of the work:** Prepare, Edit, Split, Paint, Join. One is open at a time; its few tools are beside it, each with a sign, a name and one short line. What is rarely needed is under More.
- **Parts on the right, in every tile:** color, name, hide, delete; several chosen parts become one with Group.
- **Six views** at the bottom right, in every tile. One Undo for everything.

## Cutting takes the whole window

The tiles and the parts list go away. Left is one panel, above the model the three steps: Choose, Check the cut, Done.
- Only the part that is cut is shown, and the view comes close to it. A line says so ("Only Body is shown") with "Show the rest" beside it, which shows the others faintly.
- Check the cut: how it is joined, as four pictures (Bulge first, Peg, Filament, Flat), its sliders, and the joint in the accent color inside the see-through part.
- Done: the piece moves apart, its name can be changed, everything else is back.

## Dark theme

Neutral grays without blue, nearly black behind the model, and one accent for what can be pressed or is chosen.

| Token | Before | New |
|---|---|---|
| canvas, bg | #171a20, #13161a | #0d0e0f |
| panel | #1b1f26 | #17191a |
| panel-2, hover | #232831, #2a303a | #222526 |
| field | #15181d | #0f1112 |
| border, border-strong | #2c333d, #3b4350 | #2b2e30, #3a3e41 |
| text, text-2 | #e7eaef, #a8b1be | #f3f4f4, #b4b9bc |
| accent, on-accent | #7c9aff, #0e1320 | #45e685, #08130c |

The light theme stays as it is.

## Order of work

1. Dark theme colors; cookie tools out of the 3D Editor. Neither waits for anything.
2. After Group, Ungroup and Split this part (W-80) and filament painting are in: one tab, with the tiles. The tools of both tabs move into them unchanged.
3. One list of parts and one Undo for editing, splitting and painting, so that the app no longer asks which version to keep.
4. Print as the last tile of the 3D Editor and of the Cookie Cutter, with parts of other open designs on a plate.
5. The Cookie Cutter in the same screen: its steps move as they are, its manufacturing defaults and its tests do not change. Last, because most of what works well today is there. Then the tabs go.
6. A short clip of our own for each tool (W-77).

## Generate (owner, 2026-12-28)

The 3D model generator (W-74, `MODEL_GENERATOR.md`) is a category of the same workspace, beside opening a file and starting a cookie cutter. It asks for pictures, size and wishes; the finished model opens in the same 3D view with Prepare, Edit, Split, Paint, Join and Print. This replaces the tab of its own that `MODEL_GENERATOR.md` planned. It is built after the tabs are joined and after the accuracy work on splitting.

## As built, step 2: one tab with the tiles (2026-12-28)

- **The name** is `EDITOR_NAME` in `apps/web/src/state/uiMode.ts`, and nowhere else.
- **Two places inside, one tab outside.** `editor` (the tile Edit) and `splitter` (the other tiles) stay the two internal places, with the names people have stored (`charm-studio:mode`, `print-from`, the row of open designs). So everything stored opens where it belongs, and `sharedModel.ts` goes on carrying the model between them. `charm-studio:editor-place` remembers which of the two was last.
- **The tiles** are `ui/TileRail.tsx`. For a model the open tile is `useSide.step` (`ready`, `cut`, `paint`, `join`, `save`) or the open filament painting; the panels are the ones of the old steps, in `split/ModelSplit.tsx`. Print, the last tile, showed what the old step Print had until step 4 below.
- **A model opens at Prepare**: its size is asked there and faults are found there, and a cut on a faulty model does not hold. The four cutting tools also stood beside the model in Prepare, Paint, Join and Print; since the one layout they are in Split only.
- **One way in for files** is `ui/openFiles.ts`. One GLB, OBJ or STL opens at Prepare. A 3MF, a STEP file, or an OBJ with its colours beside it can bring several shapes, settings or pictures; it opens in Edit after the questions about it. Add, "A 3D file" does that with every file, into the open design.
- **One start page** is `ui/EditorStart.tsx`: a card over the plate in Edit, and in the place of the model in the other tiles.
- **One row of open designs.** A model and its design from Edit are one entry (`tabOfModel`).
- **What is chosen and hidden** goes along (`state/chosenParts.ts`). When the changed shape is taken over, the parts that are only hidden are in it as well: it is one piece then, so they show there, and stay hidden in Edit.
- **One entry for a model and its design** in the row of open designs. A click shows what was done last (`showOpenModel`), closing closes both.
- **A design of exact shapes** has Edit and Split. The others are off and say why.

## Step 3: one Undo and one list of parts (2026-12-28)

**What there is.** Two histories, each complete for its own side: the undo steps of the design (`docStore`, patches) and the steps of the model (`past` and `future` in `split/model.ts`, whole states of the recipe with its paint, joints and ways of lying). A change of tile carries the result over (`sharedModel.ts`); the carrying itself is a step in the design.

**One order over both.** `state/oneUndo.ts` gives each step a number when it is made, and when it is taken back. It holds no shapes and copies nothing; the steps stay where they are.

- Undo takes back the step with the highest number, on the side it was made. Is that the side on screen, it is the Undo of before. Is it the other side, that side goes one step back and the usual hand-over brings the result to the open tile. The tile stays open. Redo is the same, the other way, and a new step on either side ends it for both.
- A step that a hand-over made is no step of the person: Undo goes over it. Not so when the model has no step for what it brings, such as another size before the first cut: then it is that step.
- A cutting tool, dots, a plan and brush strokes keep their own Undo while they are open.

**A part deleted in Edit** is deleted in the split as well (the step `drop` that the recipe already has), so the split stays and nothing is asked.

**When the app still asks.** Only when a split would be lost: a part of a split was changed on its own in Edit in a way the recipe has no step for (another size, mirrored, joined to another, a text on it). The first plan was to leave the question out there too. That would turn the split into one piece without its joints and with no word about it, so it stays until the recipe can hold such a change.

**One top bar.** `ui/EditorBar.tsx` is the bar of every tile: New, My designs, Save, Undo, Redo, Export, Help, dark or light, settings. Each has one place. What cannot be used in a tile is gray and says why; nothing comes or goes. What belongs to one tile is in that tile: making something new is in the tools of Edit (Add, Open, the shapes, Text, Sketch), and how Edit shows things (2D and 3D, View, the two panels) is at the end of the row of open designs. "Save the parts" is in Export. `e2e/one-bar.spec.ts` measures the places of the bar, the tiles and the view cube in every tile. In a window up to 1180 px wide the parts stand at the left in the tiles for models and at the right in Edit, so there the view cube is not at the same place.

**Split it for me** is the first tool of the tile Split, with its settings and its plan directly under it.

**What is stored.** Nothing new. Neither history is kept over a reload, as before. No new file format; an old design, model or link opens as it did.

**The list.** Every row of Edit has a color, a name, hide and delete, like the list of the other tiles. With several chosen, Group and Delete are under the list. Parts of a split can be made one only in Edit: in the other tiles that would be a new kind of step in the recipe, so a new version of the file. Not built.

**A split that was kept.** With "Keep my split" the split and the changed design each have steps of their own from then on: Undo in Split takes back only what was done in Split, in Edit only what was done in Edit, until one of the two is chosen.

**Redo past a change made in Edit.** Undo past such a change opens an earlier model. The steps that were taken back before it are kept with the state it leaves (`later` in `sharedModel.ts`, `stepsAhead.ts`). Redo opens that state with them, so each cut is one Redo again. When something other than cuts was changed after it, such as filaments, all of it comes back with one Redo. A new step on either side ends it. In Edit, where the cuts are not made, the button says that they come back in the tile Split. Undo says the same of cuts from before the model was opened again.

**A look into Edit is no step.** Three rules keep the order whole when one goes back and forth between the tiles (`oneUndo.ts`, `sharedModel.ts`):

- Undo or Redo of the model alone is not a new step, so what waits on the other side stays.
- When the design has shown the model like this before, it goes there by its own steps, back or on, and gets no new one. When it had to get a design of its own beside it, such as after a cut of a model with a shape on it, that one knows which design it came from and with which last step (`from`), and Undo and Redo go on there.
- Steps that are opened again are as old as they were then (`made`), so a later change made in Edit goes first.

**A height or a turn in Prepare is a step like a cut.** It is made on the model that is open and taken back there (`Sized` in `split/model.ts`), so what was made of the parts before it stays. While Redo still has cuts of the size that is left, the model of that size waits with its worker and a second one takes its place; once nothing waits there, it is a light step again.

**Only what is on view.** Undo in Cookie Cutter is that of its design, never of a model behind it. A step in one design ends Redo in that design and its model, not in the others. From Cookie Cutter or another design to Split, the model comes with what was done last in either of its two sides.

`oneUndoWalk.test.ts` goes through both tiles in ways drawn by lot and compares every state on the way back and on. `oneUndoMany.test.ts` does the same in 200 ways, with heights, turns, other designs, Cookie Cutter and closing among the steps; `MANY=1-3000` takes others.

**Known limits.** None of this is kept over a reload, as before. One 3D model is open at a time: when the model of another design takes its place, the first one has its cuts again when one comes back, each one Undo, but what waited for Redo in it is gone. A part hidden in Edit comes along when the model already had it, and stays behind when it was never in it. So after hiding, Undo and then Redo, the tile Split can show that part once with and once without it; nothing is lost in either design.

## One layout for all six steps (2026-12-29)

Owner, 2026-12-29: "I found it weird to use, not very intuitive. Task an agent to review all the UI elements, make sure things are easy to find and easy to use." The six steps were laid out in three ways, and the model jumped at every change of step.

**Four places that never move**, in Prepare, Edit, Split, Paint and Join; Print has the plates where the model and the parts are:

| Place | What is there |
|---|---|
| Far left | The six steps, in the order of the work |
| Beside them | The tools of the step, always as wide (`--step-w`), always with words, under the name of the step and one line about it |
| The middle | The model: same place, size, cube and views in every step. In Edit a model of many triangles is drawn smooth, as in the others (`FLAT_BELOW`) |
| Right | The parts, also while there is only one, and then with a word about it |

- **The way on** is one button at the foot of the panel, `ui/NextStep.tsx`: "Next: Split", and so on to the plates. It is the main button once the step has done its work, quiet before, and away while a tool or a plan has a main button of its own. It leaves out what has nothing to do: Join for a model in one piece, Paint for one without colors.
- **The tools for cutting are in Split only**, not over the model in every step. The window of a cutting tool has its panel at the left too.
- **Doubles that went:** "Plan the parts" (it was "Split it for me"), "Print it" in Paint (the foot does it), the arrow back in the head of the panel (New shows the start page), and the two signs for colors over the model. Nothing else went.
- **Words:** Export is Download and no longer the loudest button, AI is Ask AI, Objects are Parts. The line at the bottom of Edit has no words of the program any more; the grid and where new shapes land are behind "Building aids".
- **A step with nothing open** says what it is for. Print offers to open a file there.
- **Under 1180 px** the parts stand with the tools at the left. **Under 640 px** the model is above, the step below it.
- **The test** `e2e/by-words.spec.ts` goes from a file to a print by the words on the screen only, at computer and phone size, and counts the presses against those from before.

## Step 4: Print is a tile (2026-12-29)

**The tab Print is gone.** The whole Print page is the last tile of 3D Imagine and the last step of the Cookie Cutter. Nothing in it is rewritten: `ui/PrintPlace.tsx` is only its frame, `print/PrintTab.tsx` the page. The tiles or the steps, and the row of open designs, stay on screen around it.

| Before | Now | Clicks |
|---|---|---|
| Tab Print, from a 3D model or a design | Tile Print | 1, as before |
| Tab Print, from the Cookie Cutter | Step Print, after Save for printing | 1, as before |
| Tile Print: check the parts, turn them, filaments, magnets, assembly sheet | Tile Print, then Parts at the right of the row of open designs | 2, before 1 |
| From the inventory back to Print | The tab one came from; it opens at Print when that was open | 1, as before |
| Another design on the Print page: its tab, its design, the tab Print | Its entry in the row of open designs | 1, before 2 |

- **`print` stays a place of its own inside** (`uiMode.ts`), with the names people have stored, and `from` says whose work it shows. So a window that was closed on Print opens there again. `placeNow()` is the place whose work is on screen; one Undo and the hand-over between the tiles go by it, so both work on the Print page as in the tile it was opened from.
- **A design of exact shapes prints as it is**, without becoming a 3D model first, as in the tab before. The tile is there with nothing open too: files of the computer are printed from it.
- **Plates and Parts.** For a 3D model the tile has two halves (`PrintHalves`). Plates is the Print page and opens first. Parts is what the tile held before. They are two because both need the whole window: the plates and the model.
- **Open:** some choices of Parts are on the Print page as well (how the parts lie, the printer, the filaments). To make them one, the inside of the page has to change; that waits for the work that is going on there. Parts of other open designs on one plate (step 4 of the order of work) is not built either; the page takes files for that today.

## Step 5: the cookie cutter (2026-12-29, behind a switch)

Settings, Look, "Cookies and 3D in one tab". Off until the owner has looked at pictures; off, nothing changes and the Cookie Cutter keeps its tab.

**The tiles follow the design.** A cookie shows Cookie, Picture, Cutter, Check and Print in the column where a 3D model has its own tiles. Never both. They are the steps of the bar (`ui/FlowBar.tsx`), upright and without the row of their own: the same rules, the same names for tests.

**Inside, the places stay.** `cookie`, `editor`, `splitter`, `print` and all that is stored keep their names (`state/uiMode.ts`). `state/joined.ts` only decides which one a design is shown in: with a stamp, a cutter, a handle or a lock in it, it is a cookie; else a 3D design. That is asked when a design is opened, never while it is worked on, so deleting a stamp does not change the tiles.

| Today | With the switch on | Clicks |
|---|---|---|
| Tab Cookie Cutter | Any cookie in the row of open designs, or New | 1, as before |
| Steps above the view: Choose a cookie, Picture, Cutter, Check, Print | Tiles Cookie, Picture, Cutter, Check, Print | 1, as before |
| Step Save for printing | The button Save for printing at the top right, as today | 1, as before |
| Parts list and settings at the right, tools at the left | The same, where they are | as before |
| Create, and 3D, 2D or Both, in the top bar | At the end of the row of open designs, where a 3D model has its view | 1, as before |
| Two rows of open designs, one for each tab | One row; a click changes the tiles with the design | 1, before 2 |
| Start page of a cookie, start page of a 3D design | One start page with "A cookie cutter" and "A 3D model" at its top | 1 |
| Show all tools, Split it in 3D Imagine (right click on the design) | Show all tools, Cut it into pieces, in the same menu. The cookie keeps its tiles, with one more for what is open; a press on another tile leads back | 2, as before |

**Not touched:** the manufacturing standard, sizes, geometry, the saved project format, the phone page. `cookie-tiles.spec.ts` saves three designs (a shape, a picture, and a project of an older version) as project, STL, STEP and 3MF with the switch off and on and compares every byte but the time of saving.

**One top bar.** With the switch on, a cookie has the bar of the 3D designs (`EditorBar`, `cookie`): the same buttons at the same places, measured in `cookie-tiles.spec.ts`. Undo and Redo are those of the cookie. The main button is called "Save for printing" over both, the plain word of FRIENDLY_UI.md. On a cookie it opens the page that saves, on a 3D design the list of what can be saved.

**Files go by what they are** (`ui/openFiles.ts`). Let go on the first page of a cookie, a 3D file opens as a 3D model or a 3D design, a picture as the picture of a cookie, and a project as itself. A picture let go over the plate of a 3D design stays what it was: a raised shape there.

**Texts** take the name of a place from `placeWords` and `allToolsWords` (`state/joined.ts`), so none names a tab that is not there.

**Later:** the switch can become the default after the owner has said so, and then the old tab goes.
