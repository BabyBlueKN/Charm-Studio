# One 3D space for the 3D Editor and the 3D Splitter

Since 2026-12-28 both are one tab with tiles (W-82, `ONE_3D_EDITOR.md`). Below, "3D Editor" is its tile Edit and "3D Splitter" its other tiles; what is said here still holds.

Decided 2026-12-26 (owner: "make sure all the 3D workspaces share the same UI elements and same object").

**Who owns what.** The 3D Splitter owns the model: the file as it was opened, its colours or picture, and the list of steps that were
done to it. Every split can be made again from these. The 3D Editor has a design of the same name whose parts are made from it: one mesh
part for each part of the split. `apps/web/src/state/sharedModel.ts` joins the two and remembers which part is which, also after a reload.

**When something is copied.** Only when one goes to the other tab, and only when something changed since. Triangles go through a worker, so
the page stays usable. While one works in a tab, there is no second copy that has to be kept up to date.

**What both had the last time.** For each design one small record (`Both` in `sharedModel.ts`): a mark of the Splitter's steps, and for each
part its id, name, colours, size, place, turn and mirror as a few letters. No triangles and no pictures. It also says which file the model
was made from (`source`): steps are only ever made again on that file, and Undo in the Editor can bring back another file's shape. It is
kept after a reload too, in a small store of its own (`LinkLibrary`), with a mark that is new at each writing: a window that read another mark
writes nothing, so one that was left open never replaces what a newer one knows.
Each side is compared with it, never with the other side:

| Changed since | What happens |
|---|---|
| Neither | The tab is shown |
| Only the Splitter | The parts in the design are replaced, as one step to undo; where they were put goes along |
| Only the Editor | Below |
| Both, going to the Editor | The design stays in its tab, and the Splitter's parts come in a tab beside it |
| Both, going to the Splitter | The question below |

**What a hand-over may replace.** There is one place where parts come into a design (`bringIn`). It takes out only the mesh parts that a
hand-over brought there or took along, by their recorded ids. Just before, it looks again: the same design at the same step, the same opening,
file, steps and names as when the work began. If anything differs, or if a shape, a text or a group of one's own went along with the
model, the design stays as it is, and the parts come in a tab beside it as "Toy (2)". Holes and hidden parts are never taken along nor out.
Several models of a design become one in the 3D Splitter: what comes back takes the place of all of them, unless one was renamed since; then
it comes beside them. A model that is opened again is read once, so what is compared is what is opened.

**What a part has of its own.** `ownSettings.ts` has one list of every field of a mesh part, and what becomes of it. Hidden, locked, supports,
brim, seam and ironing go over to the new parts, also to each piece of a part that was cut, and each colour keeps the filament it was given.
When several parts became one and do not have the same, nobody can say which is right: the design stays and the split comes beside it. The
same goes for print settings of an opened file and for extra shaping, which hold only for the triangles they were made for. A new field that
nobody decided about does not compile, fails a test, and until then counts as one that cannot go over.

Undo in the Editor brings back parts of an earlier record, and that one is then what is compared with. Moves between the tabs come one
after the other, and a later one ends the work of the one before.

**The same model in two browser tabs.** The list of models counts how many times other steps were kept. Who writes with an old count gets
a copy with a name of its own ("Toy (2)") and one line that says so. The check and the writing are one transaction.

**From the 3D Editor to the 3D Splitter.**
- Moved, renamed, or parts of a split laid apart: the model stays as it is. New names of parts come along.
- Turned or resized as a whole: nine numbers in the steps (`pose` in the recipe). No triangle is copied and the picture stays sharp. Such
  a recipe has version 3, which older versions of the app refuse; without a turn nothing in a recipe is new. A turn or size that could not be
  read again (a model made thousands of times smaller) is written as a new file instead.
- Anything else (parts taken away or resized on their own, other colours, exact shapes added): the design is written as a new model file,
  with one colour for each triangle, at most 16 colours, as the 3D Editor has them. Exact shapes are worked out for it first, as finely as
  for an export; when that fails nothing is handed over.
- A GLB, OBJ or STL opened in the 3D Editor: the Splitter gets the file itself, unless it was repaired on opening. After a reload the file is gone from memory, and the
  design is written as a file as above.

**One Undo (W-82, `state/oneUndo.ts`).** Undo and Redo take the last step of either side. A part deleted in the 3D Editor is deleted in the split too.

**A split is never lost silently.** When a model that has steps comes back with another shape, the app asks. Steps that
could not be made again count too: "Use the changed shape" or
"Keep my split". With the first the changed model is opened as a new one, and the one with the split stays in Your 3D models. With the
second nothing changes, and the question comes again only after the next change.

**Painted with filaments.** Once "Paint with these filaments" was pressed, or something was painted by hand, the parts come into the 3D Editor in
just the filaments that "As printed" shows, not matched anew (`filamentsNow` in `inkChoice.ts`, `paintAs` in `meshPaint.ts`). The choices count as
a step of the Splitter (`stampOf`), so a repaint goes over, and Undo in the Editor takes it back in the Splitter as well. Turned or resized as a
whole, the model keeps its paint. "Use the changed shape" keeps it too; when single parts were painted by hand, the shape is
written as a new file and each triangle gets the filament it had (`paintFile`). What cannot come along is said. More than 16 filaments are matched
as for a file, and so is a single colour that was given none, beside those that were. The record of a hand-over (`brought`) names the filaments it
added to the design: once nothing in the design names one any more it goes, unless it was changed since. One that the person added never goes. With
more filaments than a design may have, the model comes beside it. Rolls at home that change later do not count as a
change: the Editor shows them the next time something else does.

**Undo.** Each tab has its own steps. What comes from the Splitter is one step in the Editor, so Undo there brings the parts from before
back. A size that comes from the Editor is like a size typed in the Splitter: its steps start there. In the Splitter all cuts of one plan are one
step, with what was made smooth for it: one Undo, one Redo, also when the model is opened again (`withLast` in the recipe), so half a plan is never
stored or handed on. When only a part of a plan can be made again, that part is one step too, and the cuts that wait go and come back with it. A plan kept before 2026-12-28 has no such mark, and there Undo still takes back one cut at a time once it is opened again.

**After a reload.** The design that was on screen is opened as it was last stored, in its snapshot or in My designs (`state/startUp.ts`,
`state/newest.ts`; also for a normal start and for a design brought back after a crash). The rules, so that no work is lost without a word:

- **Not by the clock.** Every change gets a number that only goes up in a window (`packages/persistence/src/steps.ts`), and a snapshot says up to
  which number its entry in My designs has everything. Time only decides for snapshots from before there were numbers.
- **Not sure means both.** When another window or device went on with the same design, both are kept in My designs, and a line says so. A
  snapshot that is replaced by one of another design is put aside first, unless My designs has all of it.
- **One write.** The contents of a snapshot, its number and its link to My designs are written together. A design that was only opened, perhaps
  from another device, never gets the link into a snapshot of an earlier state. An entry that moved apart remembers which one it was, for a
  snapshot that could not be told any more.
- **A copied browser tab** starts with the state of the original and a link marked `copy`, under an id that no entry has yet. Unchanged, it
  shows its own state, whatever the original did since. Its first change, or being set aside, makes a design of its own. It remembers which entry
  it was copied from (`of`): when that was deleted since, an unchanged copy does not bring it back. A copy made while the original had changes that
  were not in My designs yet cannot know that, and is kept as a design of its own.
- **Nothing twice.** Before something is kept beside another design, an entry with the very same contents is used instead.
- **Not stored is said.** A change counts as stored only after a write that succeeded. When the storage is full, a copy goes to the small store of
  the browser, My designs is still tried, and a message with "Save a file" stays until a write succeeds. If even the small store is full, the
  browser asks before the page closes. The small store has one copy for each window and design. It is read only under the lock of its window, and
  exactly what was read is taken out. What still finds no room is offered, one after another.
  A second state of a design that is open gets an id of its own when it is opened or brought back, so the two never share a place.
  A stored state is named by its window, design, time and number (`recordKey`), wherever it is offered, taken over or deleted. A write that had to
  wait for room stores the newest state of its design at that moment, or nothing when that is stored already. A state that was put aside has one
  place for each window and design, and goes once My designs has it or a later one. After a reload everything the window left is looked at, but
  for the very state that came back.
- **Nothing is deleted while the app starts.** Closing or reloading before the design is back leaves everything that is stored as it is.
- **Deleted stays deleted.** A snapshot with nothing that My designs did not have is not opened in a new window when its design was deleted since. A
  window that still showed it goes on showing it, and it goes back into My designs only with a change, also when its tab is closed. Only the
  version the person saw is deleted, here and in the folder: one that was kept since stays, and that is said. A design that is still on its way from
  the folder when it is deleted does not come back with it.
- **What a full storage left behind is offered.** A change that My designs did not take is offered by the next window, also when another tab was on
  screen, and nothing is written over it before that.
- **Asked only for a reason.** The browser asks before closing when something is in no store: a tab whose state differs from the one that is
  stored, or a model in the 3D Splitter whose steps, size or protected places differ from those that were kept last. An Undo counts too, and while
  a step is being written neither it nor the one before counts as stored.
- **The folder on the computer never holds things up.** Every question to it ends when nothing goes or comes for 10 seconds; something large that
  goes or comes slowly goes on (`state/sharedAsk.ts`). A design that comes from there takes a place only while that is as it was when it was asked for.
- **Another device.** At the start the folder on the computer is asked first, for at most 1.5 seconds; after that only what is here is read. When it answers later with something newer,
  a message offers it. What is on screen is never replaced by itself.

`state/neverLost.test.ts` tries all of it with whole windows on two devices, in random orders, and breaks the start off before each of its writes and
at moments in between. A plate is only empty when it was empty before.

**The view.** Both tabs use the same cube, Home, Show all, Flat, six sides, plate and colours, at the same place (`ui/ViewCube.tsx`,
`ui/SixViews.tsx`). The camera goes along with the model. A right drag turns and a middle drag moves in both. A left drag on nothing
turns the model in the Splitter and draws a selection box in the Editor, where several parts can be chosen.

**Cookie Cutter.** It has its own designs. One goes to another tab only when it is asked for, also by way of the 3D Splitter.
