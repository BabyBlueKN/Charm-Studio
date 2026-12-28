## Changelog

### One 3D model in the 3D Editor and the 3D Splitter, with the same view controls (2026-12-26)

- A model opened in one of the two is there in the other, under the same name, without opening it again. Moving, turning, resizing or
  editing it goes along; after a split the 3D Editor shows the parts. When a split would have to be made again, the app asks first and
  keeps the old one (`docs/design/SHARED_3D_SPACE.md`).
- Every 3D view has the same view cube with Home, Show all and Flat, the same six side views and the same plate, at the same place. The
  camera goes along with the model. In the 3D Splitter the right button now turns and the middle button moves, as in the 3D Editor.
- A model whose file gives no usable size (AI model sites write everything 1 to 2 units long, which reads as 1 to 2 m) opens with its
  longest side at 150 mm, and one short line says so, with a button to change it. Same rule in both tabs.
- An OBJ file with its height along y stands upright in the 3D Editor too.
- Cookie Cutter and the 3D Editor each have their own designs. A cookie design is in the 3D Editor only when asked for ("Show all tools",
  or "Open in the 3D Editor" on its tab).
- Nothing is lost when both tabs were changed: the design in the 3D Editor stays in its own tab, and the split comes in one beside it.
  Undo in the 3D Editor, names given in the 3D Splitter, a mirror and a filament colour go along too, and so do the clean colours of the parts.
- Holes, groups, texts and shapes of one's own beside a model stay in the design whatever comes back from the 3D Splitter.
- Supports, brim, seam, ironing and chosen filaments of a model go over to its pieces after a split. When several models have different ones,
  the design stays as it is and the split comes in a tab beside it.
- A page that is reloaded or closed before its design was stored has it again, from My designs. Before, the plate could be empty on a slow
  computer, with the design only in My designs.
- Which stored state is opened at the start does not depend on the clock any more. When it is not certain which came later, both are in My designs
  and a line says so. Before, a clock that was set back could bring an earlier state back over a later one.
- When the browser's storage is full, a message says at once that the last changes are not saved, with a button to save a file, and it stays until
  they are. A copy is tried in the browser's small store, and if that is full too, the browser asks before the page closes.
- Reloading twice quickly, or closing while the app still starts, no longer deletes the stored design.
- At the start, a newer state from another device is opened, or offered when that device answers late.
- A new design whose storing failed could be written over the design of the tab before it. It is kept apart now.
- When the page ends in the middle of its start, a newer version from another device is not written over at the next start, the design that was
  open is on screen again, and nothing is in My designs twice.
- A folder on the computer that stops answering does not hold up the start.
- A copied browser tab becomes a design of its own with its first change. It never takes the place of the design in the original tab.
- When a window closed with two designs that only the browser's small store had, both are back at the next start, not one now and one later. While the storage stays full, the one that is not open is offered.
  Deleting the offered copy of one leaves the other.
- A design that is brought back while another state of the same one is open no longer takes its place, or loses its own, when the storage is full.
- A design that was deleted before the shared folder answered does not come back from that folder. One that was deleted and brought back is there once.
- The browser also asks before it closes when a design in another tab, or work in the 3D Splitter, is stored nowhere yet.
- A design of a closed window that was deleted since does not come back with the next window. With no room to note a deletion, the shared folder
  is told at once, or the design is not deleted and it is said why.
- A window that comes back empty because there was no room to keep what was open says so and points to My designs.
- Brush strokes in the 3D Splitter that were not finished with Done are kept as one step when one goes to the 3D Editor, and go along. A rebuilt
  place without an answer goes, and so does a gap from Free what touches that was not kept. Protected places stay, and are let go with a sentence when the model is turned or resized in the 3D Editor.
- A change by hand in `Filaments.csv` is also seen when it is saved in the moment the app writes that file. Before, it could be missed, and the
  next change in the app went over it. The same holds while another program keeps the file busy, and for the designs and lists beside it.
- GitHub runs the app's browser tests in 7 groups instead of 6: the slowest of the 7 took 43 minutes, and its machines are sometimes slow.
- The same 3D model open in two browser tabs: the second change is kept as a copy, "Toy (2)", and never written over the first.
- A model turned or stretched in the 3D Editor is kept in recipe version 3, which older versions of the app refuse instead of cutting it
  wrongly. Recipes without a turn are as they were.

## Test results

### One 3D model in the 3D Editor and the 3D Splitter

A new browser test opens a made-up figure in the 3D Splitter, finds it in the 3D Editor from the same side, halves its height there and
finds that in the Splitter, and goes on the other way round, with Undo. A second one splits it, finds the parts in their places in the
Editor, and checks that a change there asks before the split is made again, that "Keep my split" loses nothing, and that the split model
is still in the list after "Use the changed shape". A third opens a file in the Editor, turns it, and still finds both the same after a
reload. A fourth compares the cube, the six views and their places in both tabs.

Two faults were found by these and by real figures of about 700,000 triangles, and repaired: a turn was applied again the next time one went to
the Splitter, and the parts of a split were laid apart on the plate when they came into a design that was open.

Tests that went from a cookie to the 3D Editor by its tab now ask for that from the menu of the design's tab. The six-view and cutting
tests leave the turned sides of the cube out of the smallest-size check, as some are always narrow; the six views do the same at full size.
After an independent review by Codex, `shared-safe.spec.ts` tries what could lose work: a part taken away and then another cut, Undo after
the parts came over, names, a mirror, a reload after a change and in the middle of going over, a cut that cannot be made again, two browser
tabs, an exact shape added a moment before, quick changes of tab, and a repaired file. All 14 pass, as do the 3 tests of
`shared-model.spec.ts`. Nine of them were seen to fail on the code before, for the fault they are about.

After a second review, `sharedModel.test.ts` runs the app's own code with its workers in up to two windows, and compares corners, volume
and number of triangles. One test for each of the faults found, all seen to fail on the code before, and 200 random orders of 12 steps (shape, hole,
group, rename, mirror, undo, cut, change of tab, reload, a second window) with one rule: no part and no stored split goes without a question,
and every kept design and model opens again. The code before broke that rule in three of the ten groups of orders. After a third
review the orders also have several models, hidden ones, a new size, and another window that keeps something at the moment a model is read,
and what is in both tabs is compared after every way back: that finds both faults of that review on the code before, which the first
version did not, as it never had two models and only looked for what was gone, not for what was there twice. The kernel is a stand-in there: exact shapes are boxes.
After a fourth review models with print settings are in the orders too: all ten groups fail on the code before, as do the six direct tests for
it, and all pass now. `ownSettings.test.ts` fails when a mesh part gets a field that nobody decided about.

On GitHub's slow computers the 3D Editor was once empty after a reload. What was lost there could not be seen; three ways that lead to it are
closed: a snapshot still being written as the page closes, a page of before that is still closing, and a snapshot that is not there. Each has a
test that fails on the code before. `newest.test.ts` tries which of the two states is opened, also with another window.

After a fifth and sixth review `neverLost.test.ts` runs whole windows of the app on two devices with a folder between them, in random orders:
changes, a full storage, a clock that jumps both ways, a slow or missing connection, tabs, reloading, crashes, closing, deleting, and starts that
are broken off. Every state is compared as a whole, sizes too; a warning only excuses the change it was about; and at the end nothing may be in My
designs twice, or that somebody went on from. 1,020 orders were run here (60 in the normal run, as each needs memory): nothing was lost. In one an
earlier state was left, rightly, after a warning; the test was corrected for that. With a copied browser tab as one more step, the orders are new ones. The start was also broken off at every moment and before every
write, in six situations. The kernel and the folder on the computer are stand-ins there. A state that was undone by hand counts as given up.
What it found is repaired: a new design written over the one of the tab before, a copy not offered after a crash because an empty one was newer,
a newer copy in the small store that a new window did not look at, and a design that moved apart just before the page ended.

Memory was measured (before the second review) with a made-up figure of 697,356 triangles, four times there and back with a new size each time: at most 2.5 GB before
and after, so no less. The page grows by about 17 MB each time, probably for the steps of Undo.

GitHub then showed that a copied browser tab wrote over the design of the original. Six of the eight new direct tests for it fail on the code before.
The orders found the small fault with two designs of one closed window. The missed change by hand is older than this work: the two new tests of
`designFolder.test.ts` fail on the code before. The test that clicks on a text opened its file in Cookie Cutter and looked for it in the 3D Editor;
it opens it in the 3D Editor now, as each has its own designs.

A review of that found six points. The kept copies were read before their window was known to be closed, so a state written in between could be deleted;
a file saved by hand while it was held could be written over; and of two designs of one closed window only one was offered while the storage stayed full.
All eight new tests for these fail on the code before. The rules of `neverLost.test.ts` are narrower: "not saved" excuses only that state, until it is
stored somewhere again; a state made again by Undo counts until the person goes on from it; copies of a tab are counted; and no window may come back
empty without a word. That found that a design just opened from My designs was not noted in the row of tabs, so a crash right after could leave the plate empty.
In 1,080 random orders the narrower rules then found two more faults in the app: two states of one design in one window shared their place in the small
store, and a design deleted while the folder was not reached was in My designs twice after it was brought back. Three new tests for them fail on the code before.

A second independent review found seven more ways to lose or bring back work, each now with a test that failed before: declining one design of a window
could delete the other (a stored state is now named by window, design, time and number, never by time alone); a write that waited for room could go over a
later one; a deleted design came back from an old snapshot; the page closed without asking for tabs set aside and the 3D Splitter; a deletion could go
unnoted; the second of two crashed designs was not offered; and a save to the folder could bring back a file deleted meanwhile without knowing it.
The random test excuses only the states the app itself knows it could not store, until they are stored, and follows an Undo in each window by itself.

A third independent review found seven more cases, each now with a test that failed before. A deletion took a version with it that another window had kept
since: now only the version the person saw goes, here and in the folder, and the app says when a newer one stays. An Undo of the last cut in the 3D Splitter
that could not be kept went without a question; the steps, the size and the protected places are now compared with what was kept last. After a reload a
design that only the database had was not offered when another one came back. Closing the unchanged tab of a design deleted elsewhere brought it back. A
write that had waited could bring back an earlier state; so could a state that was put aside before a later one was kept. A folder that never answers held up
a deletion for ever; it now has 10 seconds, and the design stays. And the browser asked before closing a design that was safely stored. The rules of the
random test now follow each exact state whose writing failed, and have two fixed tests of their own.

With the quick preview of a plan: the preview never goes to the 3D Editor, only the model itself does. A plan that is being cut is one piece of work: the
3D Editor waits for all of it, and the browser asks before the page closes. The numbers and colours of the parts come back with Undo and Redo, after the
other tab and after opening again; they do not count as another shape.

NOT TESTED: touch on a real tablet, and a browser other than Chrome.
