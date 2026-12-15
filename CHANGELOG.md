# Changelog

## 2026-12-15 — Cutter, handle and twist-lock toggles for new cookie sets

- Owner request: "a toggle to turn on or off handle (turn off will not create the matching recess hole on the stamp), and turn on or off cutter, and a sub toggle to turn on or off locking mechanism."
- The Shape, Picture and Name or text pages share one control: **Cutter**, **Handle**, and under the handle **Twist lock**. The Shape page keeps its own Make choice for the cutter.
- **Handle off now means no recess.** Before, a set without a handle still got the R23.3-P1 pin recess. Fixed in `commands.addCookieSet` and in the shape and picture sizing, so the size preview matches.
- **Twist lock off** builds the R23.3-P1 push-fit handle on a locating pin with its matching seat (already in the program; no new geometry). On, the default, stays the current V7 WedgeLock. New `HandleMount` ('lock' | 'pin' | 'none'), `mountRevision` and `stampSettingsForMount` in `@charm-studio/document`; `addCookieSet` takes `lock`.
- No manufacturing default changed. Printing stays on hold for both handles.

## 2026-12-15 — Workspace W-14, redesign slice 1: a short panel for cookie parts, one Cookie Cutter Studio entry

- Selecting a stamp, cutter or handle now opens with a **part card**: the finished size (the stamp keeps "N mm left under the engravings"), where the artwork came from, and the main actions: **Edit artwork** (opens the 2D artwork beside the 3D view), **Replace picture…** or **Edit text…**, and a link to the matching cutter or stamp.
- Everyday settings stay open (raised or engraved, raised height, backing, mirror; cutter height and clearance with the measured clearance). Shape details (standard, draft, fillet, walls), backing shape, handle recess, the cutter's wall and lip, position, rotation, measurements, colour and filament are folded. A folded section shows its current value (for example "V7 · draft 5°", "WedgeLock") and remembers whether it was opened. Solid or hole is no longer shown for cookie parts, which are always solid.
- The left panel and the top bar have one **Cookie Cutter Studio** entry instead of three. The shape, picture and name pages show the same Shape · Picture · Name or text tabs, so they read as one generator. Nothing was removed, only regrouped. No manufacturing default changed.

## 2026-12-15 — 2D view: the outer edge of picture artwork no longer looks serrated

- The stamp's outer outline in the 2D artwork view is now a faint solid line instead of a dashed one. Where it ran along the artwork's outer edge, half of each dash showed past the fill, so the edge looked like a fine sawtooth although the geometry is smooth. Display only.

## 2026-12-14 — Picture page: open with a file handed over by code (`openImport`)

- `openImport({ file, longestMm?, basis?: 'stamp' | 'bore', name?, autoAdd? })` in `state/pages.ts` opens the picture page with that file loaded as if the user had picked it, proportions kept at the given longest side, and the new set named `name`. With `autoAdd` the set is added once the preview is ready and nothing blocks it; otherwise the page waits for Add cookie set. It only makes new sets (never replaces a stamp's artwork). For the assistant's photo-to-cookie-set over MCP (requested by the cookie-cutter session, which owns the MCP side).

## 2026-12-15 — Stay connected to Claude or Codex (MCP)

- Owner decision: AI runs only through MCP (Claude Code or Codex as the client), no API keys.
- "Stay connected" in the design assistant keeps the current design shared with the local MCP client after one pairing: re-shared after every change, proposal, selection change or expiry (each share lasts up to 5 minutes while connected; a one-off share still lasts 45 s). Proposals are checked and previewed as before; an opt-in "apply automatically when there are no warnings" applies them as one undo step each. Unticking disconnects at once.
- The MCP browser test runs in Chrome by default and covers two edits in a row, auto-apply, undo and disconnect.

## 2026-12-15 — Assistant adds lettering

- The assistant can add text (`add_text`: text, centre, capital-letter height or the 5 mm default, raised height). The lettering is made by the text worker at that height, so strokes keep the 0.5 mm minimum, and becomes one group of editable pieces; one undo step. Edits that would overlap other pieces at a different height are refused with the location, as for manual edits.

## 2026-12-14 — Workspace W-13, slice 3: replace a set's picture in place

- **Replace picture…** on a picture stamp (stamp section of the inspector) opens the picture page for that stamp. The new picture becomes the stamp's artwork; the stamp keeps its identity, position and every setting, so its cutter and handle stay and the cutter follows the new outline. The page starts at the stamp's current footprint and measures with the stamp's own settings. One undo restores the old artwork.
- New document command `commands.replaceStampArtwork` (one undo step; refuses locked stamps, protected design pieces and invalid outlines). The old editable design and per-piece heights belong to the old artwork and are replaced with it.
- The flow bar marks Artwork as the current step while a picture is being replaced. No manufacturing default changed.

## 2026-12-15 — Numeric cut points (CX-14)

- In Artwork pieces, click or enter From and To coordinates to 0.01 mm. The preview shows how much of the line will be removed and how much will remain. Other part swaps those lengths on closed lines.

## 2026-12-14 — Workspace W-14, first part: right-click menu in the 3D and 2D views

- **3D view**: right click on an object selects it (if it was not) and offers Edit artwork (a stamp or its cutter), Duplicate, Group, Ungroup, Fit to view, Hide, Lock or Unlock, and Delete; on empty space, Select all and Fit all. A right drag still moves the camera and opens nothing.
- **2D artwork view**: right click on a piece offers Duplicate, Make solid (when it has holes), Leave out or Build again, Select all pieces, Fit artwork and Delete; on empty space, Select all pieces and Fit artwork.
- One menu component (`ui/ContextMenu.tsx`): stays inside the window, takes the keyboard while open (arrows, Home, End, Enter, Escape), closes on a press elsewhere, a scroll, a resize or losing the window.
- Not in this part: menus in the object list and on the plate; align, mirror and boolean entries; the selection-driven properties panel and the grouped tool rail (rest of W-14).

## 2026-12-15 — Printability check in the pieces panel

- After each edit settles, the contour worker checks every piece against the standard's 0.5 mm minimum feature width. When some are thinner, the panel says how many, with two fixes. **Thicken** grows thin parts to the minimum without coming closer than the 0.6 mm minimum gap to other pieces; lines get exactly 0.5 mm. **Leave out thin parts** removes only what cannot print. Both act on the chosen thin pieces, or all of them when none are chosen; both run in the worker and are one undo step. Parts blocked by the gap rule are reported.
- The assistant has the same fixes (`thicken_thin`, `remove_thin`; no pieces means all), for requests like "fix everything that violates my standards".
- Jumpsuit (Node): detection 95 ms, leaving out 215 ms (11.23 mm², none left thin), thickening all thin pieces in one pass 3.5 s (19 of 20 stay thin: the import's thickening already did what the gap rule allows).

## 2026-12-15 — Your own shapes

- Mode C custom shapes: choose pieces and use Save as shape (bookmark button), then name it. Lines are saved at their printed width; overlapping parts are merged. The shape is stored in this browser at its real size, so it can be added to any design. It appears under My shapes in the Add shape menu, is added at its saved size, and can be deleted there.
- The assistant sees the saved shape names and can place one by name (`add_saved_shape`, optional width), for example a saved cow face where the bear face was.
- Fix: the Add shape menu offered only 5 presets because two ids were misspelt; Oval and Rounded square now appear.

## 2026-12-15 — Handle seat computed once per diameter

- The V7 seat's shape does not depend on where it sits, and it follows the pressing balance point, which moves with the artwork. Its removed volume and its tessellated walls are now computed once per diameter at the origin and moved into place, so an artwork edit no longer repeats the OCCT seat cut for the preview (about 0.2 s). The exported solid still cuts the seat at its real position.
- Jumpsuit in Chrome (total / worker): piece-height edits 0.43-0.47 s / 0.17-0.20 s (were 0.62-0.70 s); move 0.5 mm 1.19 s / 0.94 s (was 1.35 s).

## 2026-12-15 - CX-13 image import

- Reduced repeated clipping and raster work during automatic thickening. The goat meets the three-second Node budget. The jumpsuit still exceeds it.

## 2026-12-15 — Faster moves: clamp early exit, cached face triangles

- The flare clamp skips neighbouring segments whose bounding box is already far enough away, and stops at the first one that is too close. The answer is the same, so the stamp is still bit-identical to the original code.
- The display mesh reuses the triangles of faces whose points have not changed, keyed by their exact coordinates.
- Jumpsuit, Chrome, from edit to rebuilt set: moving a piece 0.5 mm takes 1.35 s (was 1.6 s); a piece-height edit 0.62-0.70 s. Fresh stamp build in Node: 0.6 s.
## 2026-12-15 — Assistant edits design pieces from a request

- When the stamp's pieces are editable, the design assistant proposes structured piece edits instead of dimension changes. It can delete, set heights, move, place (centre, size, rotation), duplicate, make solid (fill holes), resize the whole design and add shapes, up to 20 operations per request.
- The model sees every piece as p1, p2, … with its centre, size, holes, height and whether you selected it, plus the design size and the standard's minimum feature width and gap. Its instructions tell it to change only what was asked, prefer the standard's defaults, and say when a request conflicts with the standard.
- Operations run through the same functions as the manual editor (state/designOps.ts) on a copy of the design. The kernel rebuilds the copy and the panel lists each operation before you apply it. Apply commits one undo step; any document change in between voids the proposal.
- The assistant can also mirror pieces and cut part of a line. Line pieces are listed with their centre-line path (up to 32 points), so the model can choose two points on it, as in "delete the line between the pouch and the bottom".
- The assistant keeps the model name and request text when its panel is rebuilt (for example while the kernel re-evaluates), so Send is never left disabled with the text gone. This is the likely cause of the intermittent CI failure in `assistant.spec.ts` (CX-11); the specs also wait for Send to be enabled.
- Shape booleans (Mode C, §4.5): `combinePieces` does union (merge), subtract (cut the others out of the first chosen piece; they are used up) and intersect, in pick order. The result keeps the target's height, name and group. Available as three buttons when two or more shapes are chosen, and as the assistant's `merge`, `subtract` and `intersect`. An edit that cannot apply (pieces that do not overlap) is reported and changes nothing.
- Solid to outline (directive §4.5): `outlinePieces` keeps a band inside each piece's edge and around its holes and removes the rest. The outer size stays the same. The default wall is the studio's rim width (1.2 mm), and it is never below the standard's 0.5 mm minimum feature width. Pieces too narrow are left solid and reported. Available as an Outline button on the selection and as the assistant's `make_outline`.
- Manual editor: Mirror left to right and Mirror top to bottom buttons for the selection (in place, outline direction kept, one undo step).
- Works through the API proxy (`/__charm`, Claude or OpenAI) and through the local MCP adapter (new `edit_design` tool). Server limits for design requests: summary 12 000 characters, body 16 000.

## 2026-12-15 — Leave out parts that cannot be printed

- Picture import: when thickening cannot bring some parts to the minimum width without merging details or closing a gap, the options now include "Leave them out". It removes only those parts and keeps everything at full width exactly. The setting is "Leave out parts that cannot be printed" under More options; it is off by default because it removes artwork, and unticking it brings the parts back. A ring with a thin section is opened there; the import warns about this.
- On the owner's jumpsuit at the 65 mm footprint: 31 thin parts, 11.23 mm² of artwork, are left out (button crosses, strap buckles, stitch marks; 5 details entirely, 13 rings opened). Nothing thinner than 0.5 mm remains, and the set still builds at 65.00 mm.

## 2026-12-14 — Workspace W-13, slice 2: export and printer settings as pages; flow bar can be hidden

- The export and the printer, filaments, plates and optimise settings open as pages like the start, picture and text pages: nothing dimmed, one page at a time, the workspace behind them inert. All five go through `openPage` (`state/pages.ts`). The flow bar marks Export while either is open.
- The flow bar can be hidden and shown from the top bar ("cookie cutter steps"); the choice is remembered with the other layout preferences.
- A Check issue leads to where it is put right: an artwork issue opens the stamp in the 2D editor, any other issue selects the part and frames it in 3D.
- Not done: a separate Check page with automatic fixes (the kernel reports issues but offers no fix actions for a built set); replacing a set's starting artwork in place (slice 3).

## 2026-12-15 — Faster piece edits: per-piece draft cache, incremental repair, cutter kept

- Editing one artwork piece no longer redrafts the whole stamp. Drafted walls are cached per piece, keyed by its own outline, height profile and margin, and only the outlines that come within its reach. A height change or a deleted piece redrafts only the pieces it touches.
- Draft repair (the rounds that pull back flares that would cross) retests only segments that moved since the last round, against candidate pairs found once. The stamp is bit-identical to before: same faces, same volume, on the jumpsuit over five different edits (`packages/kernel/test/draft-cache.test.ts`, `MEMORY=1`).
- The cutter is keyed on the stamp's backing outline instead of its artwork, so a height or interior edit keeps the cutter.
- The display mesh's feature-edge pass uses numeric vertex ids instead of string keys.
- Clamp distance queries gather each flare point's neighbouring segments once and skip `Math.hypot` except for the nearest (same answer bit for bit).
- Picture import shows the plain trace about 0.9 s after the file is chosen (marked as updating), then the thickened, exactly sized result (jumpsuit: 11.9 s, unchanged).
- Measured on the jumpsuit (lead machine). Node: a fresh stamp build 0.8 s (was 2.1 s); a piece-height edit evaluates in 0.5-0.65 s (was 3.5 s). Chrome, edit to rebuilt set: piece height 0.66-0.73 s, move 1.3-1.6 s (were 5-6.7 s). New benchmark `e2e/cookie-edit.perf.spec.ts` (`PERF=1`).
## 2026-12-14 — Workspace W-13, slice 1: the cookie-cutter flow bar; start, picture and text as pages

- **Flow bar** under the top bar: Start · Artwork · Cutter and handle · Check · Export. Each step shows its state from the document and the kernel results (to do, done, building, warnings, errors, left out) and goes where that step is done: Artwork opens the split view with the stamp selected, Cutter and handle selects the cutter, Check lists the errors and warnings of the set (a click selects the part), Export opens the export. Nothing is stored, so undo, redo and opening a file always show the right state (`state/flow.ts`, `ui/FlowBar.tsx`).
- **Pages instead of dialogs**: Cookie Cutter Studio, picture import and the text editor fill the workspace under the bars; nothing is dimmed and the top bar and flow bar stay in reach. A step of the flow bar leaves an open page.
- **Start page without a menu step**: the shape form is there at once, with Picture and Name or text as tabs. The "Dough stamp" card (the picture import with the cutter unticked) is gone; `cookie.spec.ts` reaches that case through the Picture tab.
- After review (WS-03): an open page shields the workspace (no keys, pointer or Tab reach what is behind it; one page at a time; undo and opening a file leave the page first); the Artwork step keeps the pieces being edited; Check uses only results for the current document, counts a visible part without geometry as an error, leaves hidden parts out and does not count another set's handle.
- Not in this slice: collapsing the flow bar, a Check page with fixes, export and printer settings as pages, changing the starting artwork of an existing set in place.

## 2026-12-14 — Workspace W-05: one piece editor; text and picture drops; jumpsuit in the 2D view

- The stamp's "Artwork pieces" panel and the 2D artwork view now share one selection. In the 2D and split views the artwork view is the map and "Selected artwork" has the position, size and height fields; the panel keeps its own map and fields in the 3D-only view.
- **Text and pictures as artwork**: type text in the "Stamp artwork" palette and click or drag it onto a stamp; add a picture with the palette button, or drop a PNG, JPEG, WebP or SVG file onto the 2D view or onto a stamp in 3D. Like shapes, they land on the artwork base at the drop point and become the selection.
- Box-select in the 2D view takes the pieces wholly inside the box, so details inside a large outline can be selected without it.
- Acceptance: on the owner's jumpsuit in the 2D view, the bear face is box-selected and deleted, the cow face is dropped in its place, sized and set 2 mm high, and a hollow button is made solid, with the exact stamp rebuilt after each step.

## 2026-12-14 — Workspace redesign, first increment: 2D artwork view, split view, themes

Owner directive (workspace redesign). Audit, architecture and roadmap: `docs/management/WORKSPACE_REDESIGN.md`.

- **2D artwork view** (`ui/ArtworkView.tsx`): the stamp's artwork face as a vector workspace. Click, Shift-click or box-select pieces; drag to move with smart guides and grid snapping (Alt: none); corner handles resize; a handle rotates; arrows nudge; Delete, Ctrl+D, Ctrl+A. A floating bar on the selection sets the raised height, duplicates, fills holes, leaves out or deletes. It edits the same schema 14 design through the same commands as every other tool, so undo and redo are shared.
- **3D, 2D and split views** (top bar, keys 1/2/3): the split is resizable; the 3D viewport stays mounted, so switching never rebuilds or loses the camera.
- **Shared selection and properties**: the selected pieces are application state; the properties panel shows "Selected artwork" with X, Y, W, H, rotation and raised height typed in millimetres; the status bar shows the mode, the selection's size and the cursor position in artwork millimetres.
- **Face-aware drops**: a "Stamp artwork" palette of shapes; drop one on the 2D view, or on a stamp in the 3D view. A drop anywhere on a stamp lands on its artwork base (the working face), including on top of existing raised artwork; one mapping (`state/artworkFrame.ts`) converts between artwork and world coordinates, mirror included.
- **Shell and themes**: design tokens with light and dark themes (the 3D background and build plate follow), docked tool rail, 44 px top bar, one-line create rows, resizable and hideable side panels, all remembered in the browser. No change to project files or manufacturing values.
- **Dev ports (CX-05)**: the dev server and browser tests read `CHARM_DEV_PORT`, so two worktrees can test at once.

Revision after the independent Codex review (WS-01, 12 findings, all addressed or recorded): the artwork editor owns the keyboard after it is used, so Delete or an arrow key can no longer remove or move the whole stamp (also after Escape or a toolbar click); a drag keeps the pieces it started on and ignores commands, a second pointer and cancelled pointers; the edited stamp is never guessed when two could be meant; "Rotate by" steps correctly; Fit shows pieces outside the outline; the sketch editor stays readable in the dark theme; Playwright and Vite resolve the dev port identically. New benchmark `e2e/artwork.perf.spec.ts` (`PERF=1`). A second review (WS-02) found eight more points, also fixed: keys follow the surface used last, including by keyboard focus; choosing an object in the tree or 3D view lets the artwork pieces go; editing artwork selects its stamp alone; "Rotate by" starts from 0 after an undo; a drag ends only for its own pointer and is abandoned if the document changes under it; holding V still peeks from the 2D view.

Not in this increment: text and picture drops, path and node editing, 3D highlight of selected pieces, ghost preview while dragging over 3D, restyling of older dialogs for the dark theme (see the roadmap W-05 to W-12).

## 2026-12-14 — Artwork pieces editor, partial line delete, fast exact export

- Artwork pieces: select pieces on a design map (Shift adds); move, resize and rotate the selection with numeric fields; duplicate, make solid, delete; add a shape, text or picture as new pieces; resize the whole design; set one height for several pieces.
- Make lines turns drawn artwork into editable lines (centre line and width, CX-09); Cut part removes only the stretch of a line between two clicked points, with a preview and a choice of side on closed lines.
- STL and 3MF exports are built from the stamp's exact planar faces: the jumpsuit stamp exports in about 3 s instead of about 40 s, watertight with no zero-area triangles. The display mesh gets the same triangulation fixes.
- The kernel restarts itself after a WebAssembly fault instead of keeping the error; overlapping pieces of different heights are reported with their location.

## 2026-12-14 — Jumpsuit stamp edit performance (CX-12)

Single-body V7 stamps now use a local OCCT recess cut and defer full shell assembly until an exact solid is needed. Height edits reuse unchanged drafts, and completed evaluations release obsolete geometry and display meshes.

## 2026-12-14 — Jumpsuit fixture for Node; piece tests use the owner's goat

Added `fixtures/artwork/jumpsuit-decoded.png`, a lossless PNG of the owner's jumpsuit as Chrome decodes it, so Node tests trace the same pixels as the app. It reproduces the import blocker on the jumpsuit (thickening closes holes, Add disabled; CX-10). The artwork-pieces browser test now uses the owner's goat instead of the teddy.

## 2026-12-14 — Preserve nested holes during automatic thickening (CX-10)

Fixed a pocket detection error that filled the jumpsuit body and its enclosed details, blocking cookie set import. Thickening now distinguishes a large inner hole from the surrounding hole even when their areas overlap by more than half.

## 2026-12-14 — Recover editable lines after thickening (CX-09 revision 2)

When retained artwork leaves detached fragments around joined strokes, centreline extraction now retries with shorter strokes and preserves difficult joins as original artwork. The rebuilt shape must still pass the component, hole and boundary checks.

## 2026-12-14 — Editable centrelines for traced artwork (CX-09)

The contours package can recover round strokes from thin filled artwork, split them at junctions and keep broad areas as regions. It checks the widened result before accepting conversion. Spatial indexing speeds up complex drawings, and small patches of original artwork preserve difficult joins while keeping nearby seams editable. Editor integration is pending.

## 2026-12-14 — Preserve nested holes during automatic thickening (CX-10)

Fixed a pocket detection error that filled the jumpsuit body and its enclosed details, blocking cookie set import. Thickening now distinguishes a large inner hole from the surrounding hole even when their areas overlap by more than half.

## 2026-12-14 — Jumpsuit fixture for Node; piece tests use the owner's goat

Added `fixtures/artwork/jumpsuit-decoded.png`, a lossless PNG of the owner's jumpsuit as Chrome decodes it, so Node tests trace the same pixels as the app. It reproduces the import blocker on the jumpsuit (thickening closes holes, Add disabled; CX-10). The artwork-pieces browser test now uses the owner's goat instead of the teddy.

## 2026-12-14 — Fill a hollow piece; piece rows fit the panel

An artwork piece with holes (a traced ring or hollow button) has a "Fill its holes" button that makes it solid in one undoable step; the exact stamp is rebuilt. Fixed: in the Artwork pieces list the height field's label and unit overflowed into the row's buttons and blocked clicks; rows now line up with fixed icon columns. The accuracy baseline (CX-07) now builds shapes at the 65 mm footprint default from CX-06 (full `ACCURACY=1` matrix 7/7, no skips).

## 2026-12-14 — Artwork pieces in the stamp inspector; Chrome is the test browser

A stamp's artwork can be made into separately editable pieces ("Edit pieces separately"): each piece has its own height, can be left out or deleted, and several can be given one height together; every change is one undo step and rebuilds the exact stamp. The cookie keeps its outline (stored in the design), so the backing and cutter keep their size. The stamp-wide raised height is hidden while pieces are in use. Browser tests now run in Google Chrome by default, locally and in CI (owner's browser); Edge, Firefox and WebKit stay in `PW_BROWSERS=all`.

## 2026-12-14 — Stamps built from the design, one height per piece

A stamp with an editable design now builds from it: `contours.designArtwork` flattens regions, strokes (centreline widened by its width) and hollow pieces (a rim `crownMm` wide) into detail outlines with one height each, and `debossStamp` drafts each piece to its own height. Overlapping pieces of different heights are refused rather than merged; the backing and cutter allow for the tallest piece. `setStampDesign` now writes the design and its generated outlines and heights in one undo step; moving a single outline of a design stamp is refused. Recessed pieces are reported as not yet buildable.

## 2026-12-14 — Editable cookie design model (schema 14)

Owner approved building the unified cookie editor on the PR #9 relief model. Stamps can now carry `artwork.design`: entities with persistent IDs (regions with holes, or strokes with a centreline and width), per-entity treatments (raised, recessed or hollow, each with its own height and draft), names, groups, locks and provenance. `commands.setStampDesign` validates, protects locked artwork, rejects stale edits and records one undo step; manual, AI and MCP edits will all use it. Schema 13 files open unchanged (no design). Generation from the design and the editor UI follow.

## 2026-12-14 — Path editing operations (cookie P1 groundwork)

`@charm-studio/contours` gains `paths.ts`: pick any position along a polyline (not only vertices), split there, delete the span between two picks (choosing which side on closed paths), preview that span, join ends within a tolerance and close open paths. Pure functions with 11 tests; not yet wired into the UI, which waits for the unified artwork model (see docs/management/COOKIE_PRODUCTION_PLAN.md).

## 2026-12-14 — Agent team routine

Claude leads two Codex agents on separate accounts. Added `tools/agents/dispatch.ps1`, which checks the worktree, branch, task file, account, locks and ports before running Codex with `approval_policy="never"`, and documented the team routine (roles, isolation, dispatch, cross-review) in the collaboration protocol and the queue's dispatch board. Per-worktree dev ports follow as CX-05 after CX-01. No application or manufacturing changes.

## 2026-12-14 — LEAD-01 leadership handover

Document the owner → Claude → Codex workflow, preserve existing technical authorities, and index the current implementation, branch conflicts, release holds and review procedure. Claude acknowledgement pending. No application or manufacturing changes.

## 2026-12-14 | Finished cookie set sizing (CX-06)

New image and shape sets default to a 65 mm finished stamp footprint. Select Cutter inside to request the longest opening before baking. Both dialogs show the resulting stamp and bore before creation and block sizes that cannot be met. Existing projects, explicit text heights and flat outlines keep their dimensions.

## 2026-12-14 — Digital accuracy baseline (CX-07)

Added OCCT measurements and independent binary STL checks for matched R23.5 and V7 sets. The star runs by default. ACCURACY=1 includes teddy SVG and PNG imports, heart, text and a custom heart. TEST_RESULTS records timings and known footprint differences.

## 2026-12-14 — Detail level

A new Detail level panel (toolbar, sliders icon) chooses what the view draws:
- A slider steps through Model only, Simple, Standard (the default, which matches the earlier view) and Everything.
- There is a switch for each overlay: Dimensions, Measurements, Axis arrows, Plate labels, Grid, Edges and Handles. Any other mix of switches shows as Custom.
- Dimensions label the selection's width, depth and height. The values come from the exact kernel bounds, the same ones the status bar uses. They show only while those bounds match the current design, and are hidden during a drag.
- Measurements draw the Measure tool's points, the line between them and its length.
- The axis arrows keep the same size on screen at any zoom.
- Hold V to show everything for a moment.
- Hidden handles also cannot be dragged.

The choice is a view preference kept in this browser. It never changes the project, undo history or exports, and overlays never appear in the photorealistic image.

## 2026-12-14 — Artwork import race (CX-01)

Choosing a file before the contour worker client existed silently dropped the selection, so the import summary never appeared in intermittent CI failures at `import.spec.ts:122` and `:79`. Each selection now creates and owns its worker, which is terminated when the file is replaced or the dialog closes, and superseded results are ignored. A regression test replaces an in-flight PNG with an SVG and verifies that the PNG worker terminates and the SVG imports successfully.

## 2026-12-14 — Unsaved-work protection (CX-03)

Saving the project to a file now clears the browser autosave timestamp for the saved revision, and an autosave that finishes after the save can no longer bring it back; recovery snapshots are still written. Added tests for an invalid Open leaving the project and autosave untouched, for recovering a schema-13 V7 matched set with edited dimensions, and stronger browser checks for cancelling Open and crash recovery. No manufacturing changes.

## 2026-12-14 — LEAD-01 leadership handover

Document the owner → Claude → Codex workflow, preserve existing technical authorities, and index the current implementation, branch conflicts, release holds and review procedure. Claude acknowledgement pending. No application or manufacturing changes.

## 2026-12-14 — V7 coupon print instructions (CX-02)

- The V7 supplement's coupon check now says to print the coupon set as two jobs: the PETG handle upright on the A1, and the three PLA receivers together on one X2D plate. The old wording put all four on one plate, which two printers and two materials can't share. Wording only: no geometry, default, schedule or program behavior changes (owner approval, 14 December 2026).

## 2026-12-14 — Repository public; V7 coupon gate

The repository is now public, and the standard index says so. The V7 standard's coupon check now points to the three-receiver coupon set.

## 2026-12-14 — V7 coupon files

Added the V7 coupon set: the production handle and three small receivers (nominal, 0.10 tight, 0.10 loose) as STL and STEP, with print and check instructions. Fixed an internal face left in the V7 recess where each ramp meets its stop block. The shape and volumes are unchanged, but exported meshes are now cleanly manifold. Geometry only; not printed.

## 2026-12-14 — V7 WedgeLock handle

New matched sets use the V7 WedgeLock: a Ø15 × 2.5 mm recess and a small solid handle that drops in on the diagonal and turns 45° to a stop, tightening as it turns. The base sits flush with the backing and tapers into the grip, 15.1 mm above the stamp instead of 18.7. No springs, relief channels or boss. It still sits on the pressing balance point and locks horizontal, with vertical as an option. Saved V6.1 and V6.0 projects keep their parts. Schema 13. Geometry only; printing stays on hold for the coupon check.

## 2026-12-14 — V6.1 handle placement

V6.1 handles now sit on the stamp's pressing balance point, which is the centroid of the face that touches the dough, so pressing spreads force evenly. The mount is never turned, so the handle locks horizontally along the artwork, with the vertical lock still available as an option. The backing grows around that point when needed. A fixed backing size that cannot hold the handle there is refused, and the handle is never moved. The V6.1 position and angle controls were removed. Older standards keep their placement.

## 2026-12-13 — V6.1 TwistLock

New matched sets use V6.1, the redesign recommended by the independent V6.0 review:
- 0.54 floor clearance with the seat on a print-layer boundary;
- softer, rounded 21.8 × 1.40 leaves;
- deeper blended dimples and rounded followers;
- a wider 0.20 land.

V6.1 backings grow to hold the Ø34 mount, so text and thin artwork keep the handle. Saved V6.0 projects keep and rebuild their V6.0 parts. Schema 12. Geometry only; printing stays on hold for coupon tests.

## 2026-12-13 — V6.0 TwistLock

New matched sets use the upright handle, flush circular seat and reversible detent. Schema 11 preserves older attachments. Inspectors show fixed dimensions and the print hold.

## 2026-12-13 — Pending V6 engineering study

Modeled a reversible four-pocket boss with two integral springs, a flat seating lip and spring travel limits. Recorded the geometry envelope and unresolved torque and printing risks.

Replaced the exposed flange bevel with a recessed 45° seat on the V6 research pair. Added CAD sections and mouth tolerance checks.

Added three dimensioned views of the upright V6 seat and checked the nominal bearing footprint.

Added an upright conical handle variant with a sloped socket roof, beveled flange, inlet lead and thicker neck. Seat overlap and retention remain open.

Compared bed contact for the conical handle upright and sideways.

Corrected the current preview to show the continuous reverse cone and matching socket. Earlier stepped models remain separate research variants.

Added installed and exploded CAD previews of the 2.50 mm mount.

Set the V6 research recess and flush boss to 2.50 mm on 4.00 mm backing. Preserve 0.41 mm floor clearance and reject cuts below the minimum web.

Evaluated a larger rounded boss and two compliant bridges. Reverse torque falls short in the analytical screen.

Added a circular tapered double-flat boss study with one diagonal entry and two opposed turns. Axial capture and hard stops modeled. Reverse retention and preload remain open.

Added offline OCCT handle, slide alternative and coupon models with motion, tolerance and clearance checks. No manufacturing standard, application or saved project changes.

Recorded the V6 coupon decision, dimensioned CAD views, mechanical limits, manufacturing risks and qualification sequence.

## 2026-12-12 — R23.5 parking through-holes and solid printing

Replaced blind parking seats with through-holes. Retained 100% infill everywhere. Aligned cutter and handle layers and tuned backing widths and heights while retaining the final cutter and stamp precision schedules.

## 2026-12-12 — R23.5 A1 cutter printing

Added cutter-specific height ranges with a faster body and a fine final 5 mm. The handle recipe is unchanged. See the coupon comparison in the test results.

## 2026-12-12 — R23.5 cutter profile

Set overall height to 17.00 mm and edge thickness to 0.50 mm. The outside taper starts at Z4. Retain existing stamp clearance, mounting hardware and flat lip.

## 2026-12-12 — R23.5 Handle V5.1 and flat DuoLock lip

Added a centered 4 mm grip through-hole to the manufacturing standard. The V5 mounting interface stays unchanged. Replaced the shallow travel channel with a flat lip and individual parking seats. Physical qualification is pending.

All notable changes are recorded here. Dates use the dev machine's local clock.

## [Unreleased] Charm P1

- Apply the R23.5 cutter wall profile to new cutters and preserve earlier parts in schema 10. Require standards changes to include implementation and regression tests.

- Show the design assistant in the part inspector and launch a paired Claude or Codex MCP session with `npm run mcp`.

- Renamed the app to Charm Studio: repository `BabyBlueKN/Charm-Studio`, npm workspace `charm-studio` with `@charm-studio/*` packages, window title, project files (`format: 'charm-studio-project'`, files saved as `web-cad-project` still open), STL header and 3MF `Designer` metadata. Browser storage keeps its `web-cad` names so existing autosaves, fonts and printer setups survive.

- Added a 0.25° DuoLock coupon sweep and an offline 3D viewer for the supplied straight joint variants.

- Report catalog differences after missing nozzle rules or presets while keeping the verification gate closed.

- Preserve the slim pressing lip and blade dimensions around concavities using independent offsets and adaptive planar faces. Added a 12-section STL check for the 75 mm crown cutter.

- Select imported stamp regions, move a detail with its holes in impression coordinates, and review scoped assistant or MCP moves before applying.

- Added centralized R23.3-P1 candidate settings and per-part standard identifiers. Schema 9 preserves earlier parts as legacy.

- The P1 profile now drives the sloped rim, straight V3 interface and sideways fin. Inspectors show per-part changes before switching. JPEG is available in the artwork picker.

- Select verified R23.3 reference pieces for a single-joint trial with tools/charm_coupons.py.

- New Charm jobs download a geometry-only package split by printer role, with process targets and five unverified gates. Legacy exports remain available.

- Add read-only Charm target diagnostics and measure two Wattson R4 slices.

- Opt-in local preview companion for OpenAI Responses and Claude Messages. Both use the same bounded dimension transaction and schema.

- Added assistant preview and opt-in live dimension editing with a separate worker and undo.

- Add opt-in stdio MCP selection sharing and one-use, review-only dimension proposals.

- Added read-only second opinions on worker-evaluated proposals with measured draft evidence.

- Offer shallower engraving for thin artwork and add a native-size PRECIOUS BOY cutter benchmark.

## [Unreleased] 1.1.8

- Adopt [R23.5](reference/charm-cookie-cutter/CURRENT_STANDARD.md) as the shared manufacturing target, including the bonded V5 handle, mirror checks, contour clearance, local draft rules and three-plate workflow. Application defaults are unchanged.

### Added
- Area edits after outline detection, for PNG pictures (owner request, 2026-12-11). Under the import preview, **Remove area** and **Add area** let you drag around any area, or click: with Remove, a click removes the piece under it (its counters, and whatever sits in them, stay); with Add, a click inside a hole fills it. While a tool is on, the whole original picture shows faintly behind the outline, so parts the detection missed can be added. Removed areas are outlined in red, added ones in green; **Undo** (or Ctrl+Z) and **Clear all** take edits back, and Escape puts the tool down before it closes the dialog.
- Edits are kept in the picture's own pixels (`ContourOptions.edits`, `packages/contours/src/edits.ts`) and applied to the traced fields before tracing, so they stay in place when the size, threshold or smoothing change, and the artwork is resized from what remains (removing a stray mark makes the rest fill the longest side). Drawn edges are traced exactly where they were drawn (sub-pixel, not a pixel staircase). Removing a feature inside the footprint leaves the cutter outline alone; removing at the edge trims it. Traced artwork now reports `pixelOrigin`, so millimetres map back to pixels.
- `contourDefaults.areaEditMarginPx` (1.5 px): a clicked piece or hole is grown by this much so its anti-aliased fringe goes with it.

### Project recovery fixes (#5)
- Open asks before discarding unsaved changes. Cancelling keeps the design and its Undo history intact. New also protects edits that leave the scene empty.
- Restored browser snapshots show as unsaved until you save to a file. The browser cannot verify that a snapshot matches a file on disk.
- Changing projects clears the previous autosave time. A late autosave from the old project can no longer change the new project's status.

### Known limitations
- SVG imports have no area edits (their geometry is kept as drawn); edit the SVG itself.
- A click picks a connected piece: where lines join (the teddy's bow tie touches its body outline), a click removes all of it. Use Undo and drag around the part instead.
- Edits are not stored in the project: they shape the artwork when it is added, like the other import settings.

## [Unreleased] 1.1.7

Fixes from a second Codex review (2026-12-11), mostly of the 1.1.6 fixes, and from the owner's reports on name stamps. Each fix has a test that fails on the previous code.

### Fixed
- Cutters for outlines with a narrow inlet: when the clearance or the lip closes the mouth of a pocket, the cutter had a flange face with a hole inside its cutting opening (an invalid solid, even at the default 1 mm clearance). Such pockets are now filled with solid material and reported (`cutter-pocket-filled`). A piece inside another piece's filled pocket is covered by it.
- The least gap between two blades on one lip is now a default (`cutterDefaults.minBladeGapMm`, 0.5 mm), and the check never accepts less, whatever the arc tolerance does.
- Sketch drags: a click right after a drag could commit a position from the drag before. Each drag is now one gesture: the release position is solved in full in the worker and committed when it answers (the canvas reuses that analysis instead of solving again on the UI thread). A new drag cannot start while one is finishing; a cancelled pointer discards the drag.
- Sketch profiles: whether two shapes touch is decided on the exact lines, arcs and circles instead of their sampled outlines. Tangent circles that met between sample points passed, and real gaps under 0.011 mm were refused. A shape touching one that was already left out is now left out too. The check is also faster (40 circles: 1.07 s → under 0.2 s).
- Two print actions started together (removing two plates) could both build on the same project, so the second undid the first. Printer change, plate removal and Arrange now read the project and write their change in one step, and plate removal identifies the plate when you click.
- An edit right after opening a project (a rename before the first evaluation finished) treated every loaded part as newly added and could move them.
- Opening an empty project left the previous design as the tab's autosave, so a reload could bring it back.
- The kernel could stop evaluating for good if its worker crashed while restarting after a timeout.
- A group's error could name the failing part of another group with the same geometry, or an old name after a rename.

- Text stamps of some names ("Kayden", "Jayden" in Bút Lụa) never finished building and timed out, while "Bánh quy" took about a second. Script letters standing close together made the stamp redraft them, and the last rounds asked for a 1,000,000 mm margin, which made drafting scan millions of grid cells. Those rounds now give the letters straight walls directly; both names build in about 1.5 s with the exact solids (owner report).
- The cookie preview of script names showed only part of the first letter; the dough covered the rest. Three.js rounded the raised dough's edges by moving its outline inward, and hairline strokes (down to 0.02 mm) folded over. The raised dough now has square edges and matches the imprint exactly; the slab keeps its rounded rim. The preview mesh moved to `packages/render/src/cookieMesh.ts` (owner report).
- Deleting a stamp left its cutter behind with the error "This cutter has no stamp to fit: its stamp was deleted." The cutter is now deleted with it, in the same undo step, and a message says so. A locked cutter blocks the delete (owner report).

### Changed
- A fitted backing that is too small for the handle recess grows only the side that needs it, where the shape allows (pill, rectangle, rounded rectangle, ellipse, cloud): a pill around "Emma" becomes 53.7 × 19.2 mm instead of 64.1 × 19.2. Square, circle, star, heart and custom shapes still grow evenly (owner request).
- A manual backing size is never changed for the recess; when the recess does not fit, the warning now gives a size that holds it.

### Known limitations
- Shapes left out of a sketch profile (crossing or touching) are reported in the sketch editor; the 3D part is built from the shapes that remain.
- The kernel worker's first load has no time limit.

## [Unreleased] 1.1.6

Fixes from a whole-repository review (Codex, 2026-12-11). Each bug was confirmed by a test that fails on the previous code, except the export race, which was confirmed by reading the code.

### Fixed
- Cutters for outlines in several pieces: pieces whose lips merge now share one flange in one solid. Each piece used to carry the whole shared flange, so the shells overlapped. Pieces close enough for their blade tops to merge get one blade with a thicker wall between them. In the narrow band of gaps where neither works (about 0.5 mm wide), the cutter is refused with a message that says to move the pieces or join them.
- Sketch dragging could freeze the page: near the constraint limit one drag step took seconds on the UI thread (46 s on a 739-constraint chain whose constraints conflict). The solver now factors a sparse matrix instead of a dense one. The results are the same, and that chain takes about 0.3 s. Drag previews run in a worker, one position at a time, and skip the redundancy analysis, which runs once when the drag ends.
- An undo made while a design that timed out was being retried was dropped, and the kernel showed "keeps timing out" until the next edit. The newer state is now evaluated on a fresh worker.
- Automatic placement after an add, and moves that make room, were folded into whichever undo step was on top. When something else happened before the evaluation settled (a rename), undoing that also moved the parts. They now join the edit's step only when it is the one step since; otherwise they are a step of their own.
- New Project could still autosave the previous design after the switch, so recovery could reopen it. Loading any document now cancels a pending autosave, and New Project clears the old snapshot.
- Bambu export, printer change, plate removal and Arrange now read the project and its exact results together, so a plan can no longer mix two revisions when an edit lands during the export.
- Sketch profiles accepted a hole that touches its outline (shared edge, corner or tangent circle) and sent it to the kernel as an invalid face. Loops closer than 0.011 mm are now refused with a message.
- OCCT memory: each distance measurement leaked two copies of the parts; a build cancelled just before its features leaked its solid; volumes left their mass-properties object to the garbage collector.
- An empty text object could show another text object's error, and a feature error could name the wrong feature number, because both shared cached results.
- The transformed-bounds memo of stamps and cutters had no size limit.

### Changed
- Stamp edits that cannot change the backing (minimum face wall, minimum remaining thickness, the recess walls and pin) no longer rebuild the backing outline or the cutter.
- Bambu export asks the kernel for every part's mesh in one request instead of one request per part, each carrying the whole scene.
- The manual backing size (60 × 40 mm) now lives in `packages/defaults`. The schema-4 migration keeps these values fixed, so a later change to the defaults cannot change what old files mean.

## [Unreleased] 1.1.5

### Changed
- Stamps build about a third faster, with exactly the same geometry. A teddy cookie set (stamp, cutter, handle) evaluates in 0.82–0.90 s instead of 1.23–1.37 s, and a "Happy Birthday Emma" set in Bút Lụa in 1.36–1.61 s instead of 1.92–2.08 s (Node, best of 5, nothing cached).
  - Drafting: the check for wall feet that cross each other, run on every fillet level of every repair round, keeps its points in flat number arrays and a sorted grid. Before, it built text keys such as `0:153` for every crossing and a map of arrays for every grid. The flare clamp's grid uses number keys too. The same pairs are tested with the same arithmetic, so the same points are repaired.
  - Handle recess placement: the two search filters (where the recess could go, where it surely fits) are shrunk from a simplified copy of the backing instead of the backing itself, which has thousands of points for script text. The copy is joined with the backing for the first filter and intersected with it for the second, so the first can only grow and the second only shrink. The search still walks the same positions in the same order and picks the same pose; it may run the exact fit test at a few more positions on the way.

### Changed
- The minimum raised top width is 0.5 mm by default (was 1.0), by the owner's decision. Thin lines in pictures and text keep their drawn width down to 0.5 mm instead of being thickened to 1 mm; the 3° taper and the root fillet widen them below the top (a 0.5 mm top is 0.81 mm wide at the foot of a 3 mm wall, about 1.95 mm with the 0.6 mm fillet where there is room). It stays adjustable: Minimum width in the import dialog, Minimum stroke for text. Text projects saved earlier keep their own minimum. Embossing engraving floors keep their 1.0 mm minimum.
- Raised details are tapered 5° per side by default (was 3°), by the owner's decision, so a 0.5 mm top is at least 1.0 mm wide at the foot of a 3 mm wall (1.02 mm), for stronger thin details and easier release and cleaning. The root fillet still adapts to each spot: up to 0.6 mm, less where neighbours leave less room. Switching a stamp to embossing takes 3° (engraving walls) when the draft was untouched, and back to 5°. Stamps saved earlier keep their own draft. The validation strip is now checked at 5° (foot 1.52496 mm for its 1 mm top).

## [Unreleased] 1.1.3

### Fixed
- Stamps from pictures had ragged edges after thickening, worst on the goat's horns, and the smoothing slider could not help, because it only smooths the traced outline. Thin parts grew a 0.1 mm step at a time, leaving a ledge wherever a grown piece met an ungrown one, lumps where neighbouring pieces grew different amounts, and slivers and hairline cracks around them. Thin strokes are now widened in one go along their centre line: every centre-line point gets a disk of the minimum width, so a stroke comes out evenly wide with round ends and runs smoothly into the thicker parts around it. The spacing rules are unchanged. Growth stays the minimum gap away from other details. A wedge that growth narrows inside one detail (a tapering line running into the outline) is filled, so the lines join smoothly. Counters are never filled. Step growth only finishes what is still thin. On the owner's goat, thickening takes about as long as before (2.4–3.7 s, was 3.3 s) and leaves no thin parts (4 before) and no new narrow gaps. Thickening the script name "Happy Birthday Emma" went from 20.1 s to 6.3 s.
- The sloped walls of raised details had notches at their foot (jagged dark edges in the 3D view). Where walls had too little room, single points lost all their draft while their neighbours kept it. Draft now changes gradually along the outline, at most 0.5 mm per mm, so a pinch becomes a smooth dip. Where details are crowded, slightly less draft is kept near the pinch.
- Thickening could leave points where an outline touches itself, which make invalid solid faces. They are now separated by at most 0.002 mm, and nothing of the drawing is lost.

### Changed
- Thickened text uses the same centre-line widening (thickening stays opt-in for text).

## [Unreleased] 1.1.2

### Fixed
- Stamps from detailed pictures sat on "Computing geometry" for a long time. Drafting a thickened picture outline kept retrying spots where the outline touches itself, which no draft change can fix: 40 repair rounds per region, then up to 8 redrafts of the whole region. It now stops once nothing can change, and the crossing check itself is about 3× faster. The owner's goat picture builds its stamp in 1.95 s instead of over 70 s (Node, plugged in), and the whole set in 3.7 s.
- The import dialog no longer runs the width analysis twice after thickening.

### Changed
- Thickening grows thin parts by 0.1 mm per step (was 0.05), as text already did. It takes half as many steps on a detailed picture, and a thinned part can end up to 0.2 mm wider than the minimum instead of 0.1 mm.

## [Unreleased] 1.1.1

### Fixed
- Name and text stamps could still run past the 60 s geometry limit and fail. Stamps and cutters are built from flat faces, and their exact solid is now built only when something needs it (export, measuring, grouping, features). The display, volume and bounds come straight from the faces, so evaluating "Happy Birthday Emma" in Bút Lụa now takes about 2 s in the browser, where building every solid used to take 13 s or more.
- "Thicken" for script text took over 30 s on a long name. Thin strokes in the same word are now grown together, pockets sealed off by growth are filled as they appear, and later spacing checks search only near the last change. "Happy Birthday Emma" went from 32.6 s to 20.1 s (Node); short names take about 2 s.
- Pictures with line art over coloured fills (a cartoon goat's brown horns and hooves) traced the fills as solid blobs. When the dark side of the picture splits into line art and mid-tone fills, the line art is raised, plus thin lines drawn on the fills (horn ridges, toe lines). Large fills stay flat. Plain black-on-white art is unchanged, and setting the threshold by hand restores the old behaviour.
- New cookie sets (from the studio, a picture, text, a duplicate or a paste) were added beside the plate. They now move to the nearest free spot on a plate, in the same undo step as the add. If no plate has room, the unlocked parts are re-packed, adding plates when needed.

### Changed
- The cookie preview is on by default and sits in free space on the plate (it never covers a part). With no free space it waits just in front of the plate.
- Cookie preview: the pressed areas and the imprint's walls are a dark baked brown, so the design stands out from the light dough.
- Dialogs keep their title and action buttons in view while their content scrolls. Picture import and text open with "Create" (what to make, cutter and handle) at the top. The import dialog's fine-tuning options are under "More options".
- Inspector sections fold away, and this browser remembers which are folded. A stamp's "Backing shape" now comes first.
- The left panel keeps the object list visible below the Create panel, which scrolls on its own. Panels scale with the window width.

## [Unreleased] 1.1

### Added
- **Cookie Cutter Studio** (header and Create panel). It has four starting points: a shape cutter, a picture, a name or text, and a dough stamp.
  - Shape cutters come from a library of 12 outlines: circle, fluted circle, square, rounded square, heart, star, egg, oval, hexagon, plaque, cloud and gingerbread person.
  - Sliders with hints set the size, cutter height and cutting edge. A live outline preview shows the cookie, the blade and the lip, with an approximate size summary.
  - "Cutter + stamp" makes a stamp that presses a rim inside the edge. "Cutter only" keeps the outline as a hidden stamp, which is never exported.
- **Cookie preview**: a display-only cookie next to each cutter, cut to the cutter's inside and pressed by its stamp. Toggle it with the "Cookie preview" chip on the plate bar. It is not a project object, so it is never saved, arranged or exported.
- Picture import: "Include cutter" and "Include handle" options, so a picture can become a dough stamp alone.

### Changed
- **New interface**:
  - Header: project name, file and undo actions, the creation actions (Cookie Studio, From picture, Text), view and render menus, Printer, and an Export button.
  - Modelling tools moved to a floating rail on the left of the viewport. Menus open beside it and never get clipped.
  - New Create panel; refreshed inputs, segmented controls, cards and dialogs.
  - Header items can no longer shrink under each other (in 1.0 the logo overlapped the project name and the file icons). Long names in the object list are shortened with an ellipsis instead of pushing the buttons aside.
- New stamp socket and handle from the owner's V3 design. The socket is 15 × 15 × 2.0 mm: its walls rise straight 0.7 mm, then lean in at 40° (the ceiling bridge drops from 15 to 11.9 mm), and a tapered locating pin stands in the middle. The new default handle is a flat fin (base 14.8 × 14.8 × 1.9 with a matching 40° chamfer and a pin hole; fin 3.0 → 4.5 mm thick, 15 mm high) that prints lying on its side. The round knob is still available as a handle style. Every size is editable in the inspector.
- Project files move to schema 8. Older projects keep their 15.5 × 15.5 × 1.6 recess and knob handle unchanged.
- Embossing stamps keep their 6.5 mm backing, so 1.5 mm (was 1.9) remains between engravings and the deeper socket. This is still above the 1.2 mm minimum.
- Inspector fields in two-column groups (handle base, recess size and others) no longer cut their labels to a few letters.

### Fixed
- Stamps with a "follows the design" backing left out the handle recess when the design had no room for it (thin text, small artwork). The backing is now widened under the recess, as the spec asks; fixed backing shapes are unchanged.
- Detailed designs (script text in particular) could take minutes and end in "geometry evaluation keeps timing out". The handle recess search tested ~190,000 positions when the recess fit nowhere; it now rules out impossible areas first (a two-line Bút Lụa stamp set went from 223 s to about 9 s). The cutter also reuses its stamp's backing outline instead of computing it again.
- After a geometry timeout the app needed a page reload. Undo (or any other edit) now restarts the kernel and carries on.
- Changing a part's size or shape in place (for example a stamp's backing shape) could leave it overlapping its neighbours. Unlocked parts it now overlaps move the shortest way to a free spot, or, when there is none, the unlocked parts are re-packed (adding plates if needed). The move belongs to the same undo step as the change.

## [1.0.0] First release (2026-12-10)

All ten phases of `docs/ROADMAP.md`: CAD foundation, image and SVG contours, Cookie Cutter Studio (stamps, cutters, handles), Text & Stamp Studio, printers, filaments and plates, print optimisation, Bambu Studio 3MF project export, sketches and advanced features, rendering, and production hardening. No code changes since 0.10.0; every package is now versioned 1.0.0.

Known limitations at release (`docs/RELEASE_CHECKLIST.md`): Firefox untested; no physical print evidence recorded; the licence question about the bundled Bambu Studio preset files (AGPL-3.0 data) is open.

## [0.10.0] Phase 10: production hardening (2026-12-10)

### Added
- `npm run lint` (ESLint) with module-boundary rules: a package can only import the packages it declares, only `render` and the app use Three.js, only the app uses React.
- Browser matrix: `PW_BROWSERS=all npx playwright test` adds Chrome, Firefox and WebKit to Edge.
- Tests for memory (GPU, JS and WebAssembly memory stay flat over repeated work), error recovery (kernel crash, broken and future project files, corrupt autosave) and accessibility (axe-core, WCAG 2.1 A/AA).
- `npm run test:e2e:prod`: builds the app and runs a smoke test against the production build under its strict Content Security Policy.
- GitHub Actions CI: lint, types, unit tests, build, browser tests and the production smoke test on every push and pull request; tags keep the build as an artifact.
- `docs/DEPLOYMENT.md`, `docs/SECURITY_REVIEW.md`, `docs/RELEASE_CHECKLIST.md`; README brought up to date.

### Changed
- If the geometry kernel crashes, it restarts by itself and rebuilds the design (a message says so); before, it stayed in an error state until the page was reloaded.
- The production build only connects to its own origin (the development server still allows hot reload).
- Project, image and SVG files that are too large are refused before they are read into memory.
- Accessibility: stronger text contrast for units and status text, menu and tree roles, and dialogs take keyboard focus when they open (Escape closes them right away) and give it back when they close.

### Fixed
- Reloading a tab while another tab's crashed autosave was waiting showed only the recovery offer: the tab's own design did not come back, and declining the offer could lose it. The tab's own design now always reopens, with the offer on top (found in WebKit; regression test added).
- PNG import failed in browsers whose workers cannot draw images (WebKit builds without OffscreenCanvas in workers); the page now decodes the image there.

## [0.9.0] Phase 9: rendering (2026-12-10)

### Added
- Rendering menu in the toolbar: Performance, High-quality CAD (default) and Photorealistic.
- Photorealistic mode: soft shadows, ambient occlusion, environment reflections and physically based materials. The image refines over 64, 256 or 1024 samples while the view is still, then stops. The background can be a light, dark or white studio (with a shadow on the ground) or the build plate. Save image downloads a PNG.
- Parts show their filament's finish: matte, silk, glossy PETG, translucent, metallic, sparkle, carbon fibre or wood, from the Bambu product name.
- Display meshes adapt to the part's size: small parts are meshed more finely, large ones with fewer triangles; a 65 mm part is unchanged. Exports are not affected.
- High-quality mode lowers the resolution while frames are slow on high-DPI screens and restores it when the view stops.
- Benchmarks for 50, 200 and 500 objects and for photorealistic sampling (`e2e/perf.spec.ts`, PERF=1).

## [0.8.0] Phase 8: advanced CAD tools (2026-12-10)

### Added
- Sketch → New sketch: a sketch editor with lines, rectangles, circles, arcs and construction geometry on a millimetre grid, snapping to existing points. Constraints: coincident, horizontal, vertical, fixed, distance, horizontal and vertical distance, radius, equal, parallel, perpendicular, angle, point on line, point on circle and tangent. Dimensions are edited as numbers; the editor shows the degrees of freedom left, marks redundant constraints and refuses a constraint or dimension that conflicts with the others (with a message) instead of distorting the sketch. Points can be dragged while every constraint holds.
- Sketch objects extrude (one way or both ways, with a draft angle) or revolve; Loft joins 2 to 20 closed sections (smooth or straight sides); Sweep moves a closed profile, holes included, along a path of lines and arcs. Arcs and circles stay exact arcs and circles in the solid.
- Modify menu: fillet and chamfer (all, vertical, top, bottom, or top and bottom edges), shell (open at the top or bottom, or a closed hollow), linear and circular patterns. Each is a step in the object's feature history, shown in the properties panel, where steps are edited, suppressed, reordered and deleted, each as one undo step. Works on every kind of object, including groups and cookie-set parts. A step that cannot be built (for example a fillet larger than the part) is reported on the object by number.
- Exact measurement: volume, surface area and centre of mass of an object, and the minimum distance between two selected objects; the ruler tool measures between two picked faces (distance, ΔX/ΔY/ΔZ, angle, and the gap along the normal for parallel faces). All from the exact B-rep.
- Project schema 7 (sketch, loft and sweep objects and feature lists) with a migration from schema 6 (no content change).
- `npm run validate` exports 11 Phase 8 parts (drafted square and cylinder, plate with a hole, revolved tube, lofted cone, swept quarter torus, fillet, chamfer, shell and both patterns) and FreeCAD checks them against closed-form volumes and sizes.

### Fixed during Phase 8
- First version of the "top edges" rule picked the vertical edges too (OCCT's box filter keeps edges that touch the box); found by the chamfer volume test and replaced by a plane test.

## [0.7.0] Phase 7: Bambu Studio project export (2026-12-10)

### Added
- Export → "Bambu Studio project (.3mf)": a dialog showing what the project file will contain (printer, nozzle and plate, print profile, strategy and number of height ranges, each filament with the Bambu preset it uses, parts per plate) and a compatibility report. Errors (no printer, nothing to export, a part off the plates, geometry errors, an unsupported printer setup) disable the export; warnings and notes are listed with it. The file is built in a background worker from the exact geometry.
- The project holds the complete configuration Bambu Studio needs, from Bambu's own preset files (bundled, 170 kB compressed, loaded only when exporting) resolved the way Bambu resolves them; every filament slot (Bambu products with their presets, custom filaments on Bambu's Generic preset with their own temperatures, density and flow); parts at their positions on Bambu's plate grid; per-part settings and height ranges from the print strategy; filament-to-extruder mapping on two-extruder printers.
- Plates with more than one filament: the parts on them share one set of layer heights, as Bambu Studio's prime tower requires, still with every part's critical heights on a layer; the prime tower is placed clear of the parts, near the printer's default corner.
- `npm run validate` now exports cookie sets for the A1 0.2, X2D 0.2 and X2D 0.4 (one and two filaments per plate), has the installed Bambu Studio load, slice and re-save each one plus a file downloaded in the browser test, and compares Bambu's saved files with ours independently (`tools/validate/bambu_export.py`). Skipped with a message when Bambu Studio is not installed.

### Fixed during Phase 7
- `tools/printopt/compare.ts` (Phase 6 timings) resolved Bambu presets with the include templates before the parent; corrected. A1 time estimates are 3–5% longer with the right order; layer heights, wall speeds and the strategy ranking are unchanged (TEST_RESULTS Phase 7).
- The installed Bambu Studio is 02.09.02.65 (docs said 02.09.02.62).

## [0.6.0] Phase 6: print optimisation (2026-12-10)

### Added
- `printopt` package: feature regions for every part from its own parameters (stamp recess, backing, transition and raised or engraved detail; cutter lip, wall and blade; handle base and body; text; imported profiles), each marked fast, fine (precision) or fit (dimensional).
- Five print strategies: Intelligent Cookie Cutter (default), Balanced, Maximum Speed, Maximum Detail and Custom. Presets come from Bambu Studio's own process profiles for the printer and nozzle (the catalog now holds 265 of them). Intelligent prints backings, walls, lips and handles with a fast preset and puts fine layers and slow walls only on the detail, the backing transition and the cutter blade, as height ranges whose boundaries land exactly on the feature heights.
- Optimise tab (Printer dialog, or the strategy chip on the plate bar): strategy picker, custom layer heights limited to the machine's range, the plan per part and height range with the settings that change, and for two-nozzle printers which nozzle each feature wants, which it gets and why.
- Recommendations from the supplied video (Factorian Designs, CC BY) applied with their source: slice gap closing radius 0.01 mm on parts with fine detail, slicing resolution 0.004 mm under Maximum Detail, arc fitting left to Bambu's presets.
- `bambu3mf` package: a minimal Bambu Studio 3MF project writer (objects, plates, per-object settings, height ranges, project configuration) that Bambu Studio 02.09's command line loads and slices. Used by `tools/printopt/compare.ts`, which slices every strategy with the real Bambu Studio and reports time, filament, layer heights and wall speeds.
- Project schema 6 (print strategy) with a migration from schema 5; older projects get Intelligent Cookie Cutter.

### Fixed during Phase 6
- A stamp whose artwork shapes overlap (for example a cross drawn as two bars) made the stamp builder run forever, leaving the app on "Computing geometry…". Overlapping shapes are now merged first; the same stamp builds in about 0.5 s (regression test added).

## [0.5.0] Phase 5: printers, filaments and plates (2026-12-10)

### Added
- `catalog` package with a printer and filament catalog generated from the installed Bambu Studio 02.09 (profiles 02.09.00.89) by `tools/catalog/extract-bambu.ts`: 16 Bambu Lab printers (presets per nozzle size, build volume, extruders and the area each reaches, speeds, layer heights, AMS type), 24 Bambu PLA and PETG products with their per-printer presets, temperatures, max flow, density, drying and AMS limits, and 246 official colours. Loaded only when needed (19 kB gzip).
- Printer dialog (toolbar "Printer", or the printer chip on the plate bar): model, nozzle size, nozzle material and flow per nozzle, build plate type, with the preset's facts from Bambu Studio. Setups Bambu Studio cannot slice are refused with alternatives; the X2D with 0.2 + 0.4 mm nozzles is refused because no Bambu Studio 02.09 X2D preset mixes nozzle sizes ("use 0.2 mm on every nozzle" / "use 0.4 mm on every nozzle"). Named setups are saved in the browser.
- Filaments: add Bambu products by colour (optionally only those with a profile for the chosen printer and nozzle) or custom filaments (vendor, type, colour, density, temperatures, flow; can be saved for other projects). Each part can be assigned a filament in the inspector; the viewport shows its colour. Warnings for filaments without a profile, too hot for the printer, abrasive on a soft nozzle, not AMS compatible, or unsuited to the build plate.
- Plates: several named build plates side by side, a plate bar to switch, add and arrange, excluded zones and the auxiliary nozzle's reach drawn on the plate, and placement checks (off the plate, outside the nozzles' reach, in an excluded zone, too tall, below the plate).
- Automatic arrangement: packs parts by their exact footprint with 5 mm spacing and a 2 mm edge margin (defaults in `packages/defaults`), adds plates as needed, keeps locked parts in place, one undo step.
- Project schema 5 (printer setup, filament slots, plates, per-part filament) with a migration from schema 4; older projects open with no printer chosen.
- `npm run validate` also checks the catalog against the installed Bambu Studio's own profile files with an independent Python reader (`tools/validate/catalog.py`).

## [0.4.0] Phase 4: text, fonts and backing shapes (2026-12-10)

### Added
- Text tool (toolbar "Text"): write one or more lines, pick a font from a searchable list drawn in each font, and add the result as 3D text (extruded letters) or as a debossing or embossing text stamp with its cutter and handle. Existing text and text stamps are edited in the same dialog ("Edit text…").
- Bút Lụa bundled as the default font after verifying the package (publisher's SHA-256), its SIL OFL 1.1 licence (shipped with OFL.txt and FONTLOGs), and full Vietnamese coverage; DejaVu Sans bundled as a second font. Vietnamese test sheet in `docs/test-sheets/`.
- Font import (TTF/OTF): stored only in this browser, keyed by the file's SHA-256, never written into projects or exports; Vietnamese coverage reported on import.
- `typography` package (harfbuzzjs 1.6.4, MIT): HarfBuzz shaping with kerning and mark positioning, capital height in mm from the font's cap height (10.0 mm default), letter and line spacing, alignment, bold (outline growth), slant, and text on an arc (by radius or angle), circle or ellipse, bent up or down, with cursive joins kept.
- Stroke check: strokes thinner than the minimum (1.0 mm) are reported with the capital height that would fix them; thickening is available as an option (separate from bold).
- Stamp backing shapes: follows the design (default), pill, rectangle, square, rounded rectangle, circle, ellipse, star, cloud, heart, or an imported outline. Automatic size (smallest shape that holds the design, centred, grown for the handle recess) or manual size; a backing too small for the design is refused with its minimum size and one-click fixes. The design is never scaled or cut to fit. Dragging the resize gizmo on a shaped stamp sets the backing size.
- Project schema 4 (text nodes, text stamps, backing settings) with a migration from schema 3.
- `npm run validate`: FreeCAD checks of text exports (capital height of "H", a Bút Lụa stamp on a manual 70 × 30 mm pill with its cutter, arc text on a circle).

### Fixed during Phase 4
- Thickening Bút Lụa's hairlines took 15 s for two words and turned the letters into blobs: thickening is now opt-in for text, the check takes about 0.3 s, and the preview appears in about 20 ms while it runs. When thickening is chosen it uses 0.1 mm steps and finds thin parts with a coarser (0.01 mm) arc tolerance (about 5 s instead of 15 s for "Bánh quy" in Node).
- A font imported right after opening the dialog never finished loading: the text worker's first messages arrived while HarfBuzz was still loading and were dropped. The worker now signals when it is ready (covered by the e2e test).
- A speed-up that also simplified the input of coarse 2D offsets reached the stamp and cutter code and hung OCCT on the teddy cookie set (found when the full test suite and the fixture generator ran for an hour); it was removed. The teddy set test and the 53 validation fixtures cover it.
- A failed stamp build showed a size readout computed from the backing alone; it is hidden while the part has an error.

### Changed
- The automatic (follows the design) backing is now always one piece: separate words or details are joined by a closing, and the bridging distance is reported. Before, a design with separate parts got a stamp with several loose backings.

## [0.3.0] Phase 3: stamps, cutter and handle (2026-12-10)

### Added
- Debossing stamp (4.0 mm backing + 3.0 mm raised detail = 7.0 mm): the raised tops are the artwork exactly; walls drafted 3° per side outward toward the base (1 mm top → 1.31445 mm base) with an automatic root fillet. Where a detail lacks room for the full flare, its walls are made steeper (never touching neighbours) and this is reported.
- Embossing stamp (6.5 mm backing, 3.0 mm engravings, 3° draft, floor fillet): the remaining thickness above the handle recess is measured (1.9 mm by default) and settings that leave less than the minimum (1.2 mm) are refused with the reason.
- Handle recess 15.5 × 15.5 × 1.6 mm, placed automatically near the pressing centre (not the bounding-box centre), with a manual position that warns when it does not fit.
- Detachable handle: 15 × 15 × 1.5 mm base and an editable knob (stem, 45° flare, grip, rounded top) that prints without supports.
- Silhouette cookie cutter around the stamp: 1.0 mm clearance per side (never less), 20 mm tall, 1.0 mm cutting edge, 3.0 mm wall at the 3 mm lip height, 7.0 mm lip with flange and fillet; outside taper only, vertical inner wall. Thick blade tops in tight inside corners are reported.
- "Add cookie set" in the import screen (debossing, embossing, or a plain outline as before), inspector sections for stamp, cutter and handle, issues shown on each part, and a cutter cross-section view.
- Project schema 3 (stamp, cutter and handle nodes) with a migration from schema 2.
- `npm run validate`: FreeCAD cross-section and size checks; 12 new STEP/STL cases measure every Phase 3 default on exported files.
- earcut 3.2.4 (ISC) for display meshes of planar faces.

### Fixed during Phase 3
- The browser's OCCT build crashed ("memory access out of bounds") when meshing the teddy cutter: wrappers for every vertex, edge, wire and face were never freed, and offset contours had sub-micron edges. All wrappers are freed, points closer than 0.1 µm are merged, and contours are simplified within 1 µm (cutter 57,909 → 13,585 faces). Regression test: `cookie-eval.test.ts`.
- Rebuilding a teddy cookie set took 12.9 s in the browser: display meshes and volumes of faceted parts now come straight from their planar faces (exact), 6.1 s now.
- Sewing thousands of faces took 20 s: solids are built as one shell with shared edges (1.4 s).
- The cutter clearance measured 0.99997 mm (arc chords and grid rounding): the inner wall is offset by a further 0.005 mm, so it is never below 1.0.
- The cookie end-to-end test could read results from before an edit reached the document.

## [0.2.0] Phase 2: image, SVG and contour engine (2026-12-10)

### Added
- `contours` package: PNG tracing (background removal by transparency or border colour, automatic Otsu/Ridler–Calvard threshold, inversion, marching squares, corner-preserving Taubin smoothing, simplification), a strict SVG importer that keeps vector geometry (paths, shapes, strokes, `use`, transforms, CSS), noise removal, repair and validation.
- Feature-width and gap analysis; intelligent thickening that grows only thin parts, never merges details, closes counters or erodes artwork, and offers alternatives when the minimum cannot be met.
- Import artwork screen (toolbar "Import"): before/after preview, highlighted thin parts and narrow gaps, all import settings, alternatives as one-click buttons. Processing runs in its own Web Worker.
- `profile` node (imported outline extruded to an exact solid): resize (proportional width/depth, or per-axis with the gizmo), height edit, works as a hole in groups, saved in project files.
- Project schema 2 with a migration from schema 1.
- Permanent teddy-bear test fixture (SVG and PNG) and independent shapely contour checks in `npm run validate`.

### Fixed during Phase 2
- Thickening the teddy took 10.7 s and its point count grew sixfold: added material is simplified to 0.002 mm each step (1.4 s now).
- Thickening could seal hairline channels and counter corners into new holes (found by the independent shapely check): new narrow pockets inside one detail are filled, narrowing between details is cut back, and extra holes are filled and reported.
- The import dialog's worker was terminated by React StrictMode's double effect run in development.

### Fixed after the Phase 2 code review (self-review by Claude, at the owner's request)
- An island's counter inside another counter could be taken for a sealed pocket and filled, which made the safety check throw away all thickening; holes now belong to the smallest original counter that holds them.
- Thickening at the outer edge made the design larger than the requested size (teddy: 65.1 mm instead of 65) without saying so: the import screen now shows the size that will be added, and an info message gives both sizes.
- With "Outer silhouette only", the import screen still showed line-width warnings and thickening options that do not apply to the silhouette.

## [0.1.0] Phase 1: CAD foundation (2026-12-09)

### Added
- npm-workspaces monorepo: `core`, `defaults`, `document`, `kernel`, `render`, `persistence`, `io`, and `apps/web`.
- Exact geometry kernel: OpenCASCADE (WASM, via replicad) in a Web Worker, with cancellation of stale jobs, an LRU shape cache keyed by geometry content (transform edits never rebuild geometry), and automatic worker restart on a hang.
- Ten parametric primitives: box, rounded box, cylinder (elliptical), tube, sphere (ellipsoid), cone/frustum, pyramid, torus, wedge, polygon prism.
- Non-destructive groups: solids are unioned (or intersected) and holes are subtracted.
- Document model with immer patches: undo/redo for every edit, with coalescing of continuous drags.
- Three.js viewport: on-demand rendering, build plate, move/rotate/resize gizmos with snapping, click/shift/box selection, workplane on a face, place on face, view presets, fit, quality/performance render modes.
- Inspector with precise numeric fields that accept arithmetic expressions; object tree with rename, hide, lock, group/ungroup; align, distribute, mirror, drop to plate, duplicate, delete.
- Exports: binary STL from a fine tessellation (0.005 mm, welded, watertight) and STEP AP214 from the exact B-rep, in millimetres.
- Native `.wcad` project files (schema version 1, migration from schema 0, strict validation of hostile input), IndexedDB autosave, reopen on start, and crash recovery.
- Independent validation harness (`npm run validate`, Python trimesh) and Playwright end-to-end tests on Edge.
- Phase 0 documentation: architecture, numbered requirements, geometry specification, roadmap and risk register, test plan, Bambu compatibility notes, print optimisation notes, font licences, AGENTS.md.

### Fixed during Phase 1
- Sphere STL was not watertight (degenerate pole triangles): export meshes are welded.
- Torus export was far too dense: export tessellation set to 0.005 mm / 0.1 rad.
- Edit latency at 50 objects was about 455 ms because the evaluator's per-node `setTimeout(0)` was clamped: it now yields on a time slice through an unclamped task (50 ms median).
- False crash-recovery prompt after a normal reload: the session marker moved to synchronous localStorage.
- Group origin was pulled below the plate by holes: the origin uses solid children only.
- Bounds showed −1e-7 from OCCT tolerance: rounded to 1e-6 mm.
- Fit/view could flip the camera's up axis.

### Fixed after the independent review
- Save marked later edits as saved and could overwrite another project's file: revision-based dirty state, file handle bound to the project.
- Rotation decomposition near ±90°, resize side effects and silent clamping, double-applied nested ungroup/mirror/align/drop, duplicate offset inside rotated groups.
- Locks (including inherited locks) are enforced in every editing command and reflected in the UI.
- Exports refuse empty results and coordinates beyond 65,536 mm; STL is encoded in the worker.
- Schema-0 files keep scale magnitudes, or are rejected with a readable message when they cannot be represented.
- Stale kernel results are never measured; superseded evaluations stop early.
- Workplane and place-on-face snap to the exact B-rep surface (the UV projection bug is fixed) and are single undo steps.
- Numeric fields keep full precision; Escape discards; blur never commits twice.
- Autosave and crash recovery are per tab (session id + heartbeat); a live tab is never "recovered" by another.
- Resize is disabled with an explanation for groups and multi-selections.

### Fixed after the second independent review
- A save still running when another design (even a copy with the same project id) was opened no longer links the new design to the old file; saves run one at a time, in order.
- Duplicated browser tabs get their own autosave session (Web Locks), seeded from the original; a backgrounded live tab is never treated as crashed.
- Recovery copies the snapshot into the new tab in one transaction before removing the source, and refuses if the snapshot changed; accepting recovery asks before replacing unsaved work.
- Duplicate into a locked group and delete of a group with a locked descendant are refused; align refuses a reference inside a moved group.
- Resize keeps untouched parameters bit for bit; numeric fields show and step from the exact stored value.
- Toolbar actions are disabled when every selected object is locked; measurements are hidden while results are stale.
- Workplane and place-on-face never fall back to display triangles, ignore replies for an older project, and reject points outside a trimmed face (such as a tube bore).
- Kernel: cancellation is checked between every boolean inside large groups, partial builds are never cached, OCCT objects are freed on errors, and worker calls (exports, face picks) time out and are rejected when the worker fails or restarts; a design that hangs twice is reported instead of retried forever.

### Validation
- STEP exports are now independently re-imported in FreeCAD 26.3 (13/13 pass). The validator finds per-user FreeCAD installs and uses exact bounding boxes.

### Known limitations
See the Phase 1 section of `docs/TEST_RESULTS.md` and the statuses in `docs/REQUIREMENTS.md`.
