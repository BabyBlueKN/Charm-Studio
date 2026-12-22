# Workspace redesign: unified 2D/3D modelling

Owner directive 2026-12-14 (second directive of the day): make Charm Studio a cohesive, modern CAD workspace for FDM, with a real 2D artwork editor, a synchronised 2D/3D split view, face-aware drag and drop, and per-piece artwork properties, without regressing the cookie cutter standard or delaying the cookie workflow. This file holds the audit, the design, the roadmap and the record of what is built. Cookie-specific backlog stays in [COOKIE_PRODUCTION_PLAN](COOKIE_PRODUCTION_PLAN.md); measured evidence in [TEST_RESULTS](../TEST_RESULTS.md); manufacturing values only in [CURRENT_STANDARD](../../reference/charm-cookie-cutter/CURRENT_STANDARD.md) via `packages/defaults`.

Status words: **Built** (in the program, with automated tests named here) · **Partial** · **Planned**. Tags as in memory: [O] owner, [L] lead, [V] verified, [P] proposal.

## 1. Audit (branch `claude/compassionate-fermat-ugoogk` @ `e2ab57f`, 2026-12-14)

### What exists and is kept

| Area | State | Decision |
|---|---|---|
| Geometry | OCCT B-rep in a worker (`packages/kernel`), Clipper2 2D (`packages/contours`), stale-job cancel, exact measure and export | Keep. No engine or framework change (directive §12) |
| Document | `DocumentStore` with Immer-patch undo/redo, schema 14, command functions (`packages/document/src/commands.ts`) | Keep: it already is the single authoritative document and command history |
| Artwork model | `StampArtwork.design` (schema 14): entities with persistent IDs, regions or strokes, per-entity treatments (height, draft, mode), groups, locks, cookie outline | Keep: it is the "persistent editable artwork definition" the directive asks for |
| Artwork edits | `state/design.ts`: `editDesign` → `designArtwork` → `commands.setStampDesign` (one undo step, nothing committed on error) | Keep as the only write path for 2D, 3D drops, panels and later AI |
| 3D viewport | Three.js `Viewport` (`packages/render`): pick, box select, gizmos, workplane, measure, dimensions, detail levels, plates | Keep; add theme colours |
| Face tools | Exact face resolve (`kernel.resolveFace`), place on face, workplane from face, primitive drop on a face | Keep; artwork drops reuse the pick |
| Standards | R23.5 cutter, Handle V7.1 (glued), defaults centralised | Untouched by this work |

### Problems found

| # | Problem | Evidence |
|---|---|---|
| A1 | Artwork was editable only as a list in the right panel; no 2D workspace, no direct manipulation | `ui/DesignPieces.tsx` |
| A2 | Piece selection lived in one component's local state, so no other view could show or use it | `useState` in `DesignPieces` |
| A3 | Shell spent space on chrome: 52 px bar, floating tool rail over the viewport, large create cards with two-line descriptions, 10–16 px radii, fixed panel widths, no way to hide a panel | `styles.css`, `ui/Library.tsx` |
| A4 | Colours hard-coded (`#fff`, `#fbfcfe`, `#2563eb` …) in about 60 rules; no dark theme possible | `styles.css` |
| A5 | Adding artwork to a stamp meant the import or text dialog, or (in flight) panel buttons; nothing could be dragged onto a stamp | — |
| A6 | Three separate 2D surfaces with their own pan/zoom and picking: import dialog canvas, sketch dialog SVG, panel design map | `ImportArtwork.tsx`, `sketch/`, `DesignPieces.tsx` |
| A7 | Status bar had no mode or cursor position; the selected piece's size was nowhere | `ui/StatusBar.tsx` |
| A8 | One fixed dev port made two worktrees test each other's code (queued as CX-05) | `vite.config.ts`, KNOWN_ISSUES |

### Layerling and Tinkercad: what is taken

Source study: [LAYERLING_INVESTIGATION](../research/LAYERLING_INVESTIGATION.md) (pinned commit, AGPL-3.0-only, licence stance [O] in memory). No Layerling code is used in this increment.

| Pattern | From | Use here |
|---|---|---|
| Drag a shape from a palette onto whatever is under the cursor; it rests on that face | Tinkercad | Kept for primitives; extended to artwork shapes that land on the stamp's artwork base |
| Slim icon rail, viewport-first layout, contextual right panel | Both | New shell (§2) |
| Workplane concept (model on a chosen face) | Tinkercad | Already present; the 2D view is the artwork-face case of it |
| Solid/hole grouping instead of a boolean menu | Tinkercad | Already present |
| Mesh-first kernel, split to triangles | Layerling | **Rejected**: breaks hard rule 1 (exact B-rep is the truth) |
| Shape generator registry, exact plane split, arbitrary-plane mirror | Layerling (ideas only) | P2, owner tabled them on 2026-12-14 |

## 2. Workspace layout and visual direction

```
┌ top bar 44 ─ panel toggle · brand · name · file · undo/redo · create · [3D|2D|Split] · view · render · detail · printer · theme · help · Export · panel toggle ┐
│ rail │ left panel (resizable, hideable) │ centre: 3D, 2D or both (divider) │ right panel: properties (resizable, hideable) │
│ 44   │ Create · Stamp artwork · Basic   │                                   │ Selected artwork · object properties          │
│      │ shapes · Objects                 │                                   │                                               │
└ status 24 ─ mode · units · snap · selection size · piece size · cursor X Y · geometry · autosave · kernel ┘
```

- **Tokens** (`apps/web/src/workspace.css`): every surface, text, border, accent, state and 2D-canvas colour is a custom property, defined once for light and once for `data-theme="dark"`. Radii 6/4 px, 26–30 px controls, one accent, no gradients except the brand mark. Theme follows the system until the user picks one; the 3D viewport background and build plate follow it (`Viewport.setTheme`).
- **Compact shell**: tool rail docked (no longer floats over the model), create cards reduced to one-line rows (descriptions moved to tooltips), panel widths draggable (200–460 px) and each panel can be hidden; all remembered per browser (`state/workspace.ts`, key `charm-studio:workspace`).
- **Context**: the right panel shows "Selected artwork" (X, Y, W, H, rotate, raised height) above the stamp's own properties when pieces are selected; a floating bar on the selection carries height, duplicate, make solid, leave out, delete.
- **Known gap**: older rules in `styles.css` (dialogs for import, text, printing, sketch) still hold literal light colours; they are legible in the dark theme but not restyled. Tracked as W-11.

## 3. Unified 2D/3D editing architecture

One document, one history, one selection, one coordinate mapping. Nothing is copied between views.

```
        2D artwork view ─┐                         ┌─ 3D viewport (display meshes)
   properties / context ─┼─► state/artwork.ts ─►   │
   3D face-aware drop ───┘   (actions)             │
                                │                  │
                     state/design.ts editDesign    │
                                │ designArtwork (contours)
                     commands.setStampDesign ──► DocumentStore ──► kernel worker (exact B-rep) ──► results + meshes
                                                     │ undo/redo (Immer patches)
                 state/workspace.ts: view, theme, panels, pieceSel {stampId, ids}, cursor
                 state/artworkFrame.ts: artwork mm ⇄ world mm (the only mapping)
                 state/snap.ts: guides + grid (pure)
```

- **Source, preview, manufacturing geometry are separate.** Source: `CookieDesign` (artwork mm as the cookie reads, Y up, heights from the working face). Preview: SVG in 2D during a drag (a transform on the selected pieces, no kernel call), display meshes in 3D. Manufacturing: OCCT solids rebuilt once per committed edit; export and measurement use only these.
- **Coordinates** (`state/artworkFrame.ts`): the working face is the plane z = backing thickness in the stamp's frame; x is negated when the stamp mirrors its artwork. `artworkPointFromWorld` drops the distance from the face, which is what makes a drop on raised artwork land on the base. Round trip tested at a moved and rotated stamp, mirror on and off, to 1e-9 mm.
- **Height vs world Z**: a piece stores its height above the working face (`Treatment.heightMm`). World Z never appears in the artwork UI; the properties label says so.
- **Views** (`ui/Workspace.tsx`): 3D, 2D, split. The 3D viewport stays mounted in all three (hidden under the 2D view), so switching keeps camera, meshes and gizmo. Keys 1, 2, 3.
- **Active stamp** (`activeStamp`): selected stamp, else the stamp of a selected cutter, else the only stamp; with several stamps and none selected the view asks instead of guessing.
- **Undo/redo**: every 2D gesture commits through the same store, so Ctrl+Z works identically from either view; a drag is one step.

## 4. Face-aware placement and snapping

- **Surface classes on a stamp** (directive §6): artwork base (working face), raised artwork tops, perimeter, back, latch geometry. Artwork placement has one valid target, the artwork base, so the rule is: *any* pick on a stamp maps to the base through `artworkPointFromWorld`. Built and tested by dropping onto a raised top (stamp stays backing + 3 mm tall).
- **Placement modes**: auto-snap to face (built for artwork → stamp base and primitives → any face, existing); snap to selected face / workplane (existing tools, to be folded into one mode switch, W-07); free placement and manual offset (planned, W-07).
- **Snapping engine** (`state/snap.ts`): candidates are box edges and centres of other pieces and of the cookie outline; nearest within 6 px wins and draws a guide; otherwise the selection centre snaps to the project grid; Alt disables both. Pure and unit-tested. Planned: corners/midpoints of paths, equal spacing, stamp boundary inset, reuse in the 3D gizmo and the sketch editor (W-08).
- **Not built**: live highlight of the target face and ghost preview while dragging over 3D (the drop itself is exact; W-06), text and picture drops (W-04, needs the peer piece editor merged), an explicit target override (only one valid target exists today).

## 5. Roadmap

### First: cookie cutters in real use (owner, 2026-12-15)

The owner's top priority is the UI and the cookie cutter generator. Everything else waits until the owner makes real cutters with the app. Order:

| Step | What | Done when |
|---|---|---|
| C1 | Redesigned screens combined and merged: W-16 to W-16d, W-17, W-18, W-20a, W-20b, W-21 | **Done** (2026-12-15, PR 86): full checks green; the lead walks every screen as a first-time user |
| C1b | What the [comparison with other programs](../research/FEATURE_COMPARISON.md) says matters first: a copied set is a set (W-30), the "Will it cut?" check (W-29) and more ready-made cookies (W-28) | W-30 and W-29 merged with tests; each library batch looked at before it ships |
| C2 | One clean run for each way to start (shape, picture, photo, name) from start to saved files | Files open in Bambu Studio and slice without errors; problems found are fixed first |
| C2c | **Print settings in saved files** (owner, 2026-12-19): Fast, Fine detail, Ultra fine detail or Shapes only on the save page | **Built** (2026-12-19): `printing/exportQuality.ts`, `ui/save/QualityPicker.tsx`; R23.5 section 4 settings on every cookie part; files named `-<Quality>-NotSliced`; `export-quality.spec.ts`; all three qualities slice in Bambu Studio 02.09 (A1 0.2, `tools/bambu/slice-quality.ts`). Left: other printers, P1 audit, a print |
| C2b | Stamp files for the owner's production setup: X2D with 0.2 mm on MAIN (raised details) and 0.4 mm on AUX (backing) | **Export built and sliced** (2026-12-15, `fineStamps.ts`): two real stamps pass the owner's slicer check. MAIN flow stays at its 2 mm³/s limit. Export button built ("More options" on the save page), allowed by the owner decision of 2026-12-19. Left: the owner's print |
| C3 | V7 fit test: three receivers (PLA) and one handle (PETG), all on the A1 | **Printed** (owner, 2026-12-15): receiver 3 (tight, 3 notches) fits best and does not come undone easily; without glue it becomes much easier to undo after a couple of turns, but does not wobble; with glue it holds well. Not reported: pull-out, printer and filament used. **Decided (owner, 2026-12-16): glued by default.** V7.1 takes the number 3 fit, with one handle for each stamp. New sets come without a handle; handles are made by the plate, and a flat one fits a stamp with no hole (not printed yet) |
| C4 | First real cookie set | Owner prints, bakes and reports: dough thickness, recipe, cutter size and baked size, whether the stamp pushes the cookie out, the smallest line still visible. Release gates updated with the result |

Continues alongside (owner, 2026-12-15): W-22, the filament library.

Waiting until C4: W-31 to W-39 (see the comparison) and W-23 to W-27 (filament colours, position and supports, splitting, import, phone version), the full Sketch workspace, new 3D Editor tools. Exception: fixes that could spoil a print, such as a custom TPU, ABS or ASA filament getting PLA settings.

IDs are W-nn (workspace). Order within a priority is the build order.

| ID | P | Item | Status |
|---|---|---|---|
| W-01 | P0 | Tokens, light/dark theme, compact shell, docked rail, resizable/hideable panels, status bar mode + cursor | **Built** (`artwork.spec.ts` "shell", `workspace.test.ts`). Not covered by a test: dragging the panel and split dividers, the cursor readout |
| W-02 | P0 | 2D artwork view: pan/zoom, grid, select (click, Shift, box), drag move, corner resize, rotate handle, nudge, delete, duplicate, make solid, leave out, per-piece height, numeric X/Y/W/H | **Built** (`artwork.spec.ts` 2D tests, including handles, Shift-click, nudge, numeric H, fit, wheel zoom, pan and keyboard isolation). Not covered by a test: leave out / build again from the floating bar, snapping guides in the browser (unit-tested in `snap.test.ts`) |
| W-03 | P0 | Shared piece selection in the store; split view; one coordinate mapping | **Built**; the panel list (`DesignPieces`) still has its own selection until the peer branch merges |
| W-04 | P0 | Artwork palette (shapes, text, pictures); drop in 2D and face-aware drop in 3D | **Built** for shapes, text and picture files (`artwork.spec.ts` "drops", "text and pictures"). The tests deliver the drop event; starting the drag from the palette or the desktop by mouse is not automated |
| W-05 | P0 | Merge the piece-editor branch (map, add text/picture, cow-face scenario), move its selection to the store, remove the duplicate map | **Built**: the panel uses `pieceSel`; its map and selection fields show only in the 3D-only view (the 2D view is the map otherwise); one add path (`state/artwork.ts addArtwork`, sources in `state/artworkSources.ts`); box-select takes pieces wholly inside the box. Tests: `artwork.spec.ts` "jumpsuit in the 2D view", `jumpsuit.spec.ts` (panel, 3D view) |
| W-06 | P1 | 3D: highlight selected pieces, hover highlight of the artwork base and ghost while dragging | **Built** (PR 72: selected pieces outlined in 3D; 2026-12-15: artwork base outline, ghost and target label while dragging, `artwork.spec.ts` "drops") |
| W-07 | P1 | Placement mode switch (auto / selected face / workplane / free / offset) for all drops | **Built** (2026-12-15): "Drop on" and offset in the status bar (`state/placement.ts`, `artwork.spec.ts` "placement modes") |
| W-08 | P1 | Snapping engine v2 (path corners and midpoints, equal spacing, boundary inset) shared with gizmo and sketch | **Built for the 2D view** (2026-12-15): one pure module (`state/snapping.ts`, replaces `state/snap.ts`) for piece moves, corner resizes and line points; grid, edges and centres, path corners and midpoints, equal spacing, outline margin; nothing pulled further than 6 px, Alt off; snap menu (`ui/SnapSettings.tsx`), choices in the workspace preferences (`snapping.test.ts`, `artwork.spec.ts` "a dragged piece snaps exactly"). The 3D gizmo and the sketch editor still have their own grid snapping: planned |
| W-09 | P1 | Path editing in the 2D view: nodes, delete a segment, delete between two points (`contours/paths.ts` `removeSpan` exists), stroke width | **Slice 1 built** (2026-12-15): Cut tool in the 2D view and on the 3D stamp, one shared cut (`state/lineCut.ts`), drawn in both views and the panel; Enter deletes the part in one undo step (`artwork.spec.ts` "cut part of a line", "the same cut picks"). **Points** (CX-31, merged 2026-12-19, #155) edits pieces, holes and lines in 2D. Drag to move, tap an edge to add, Delete to remove, Shift-click to select several, arrows to nudge by 0.1 mm or Shift+arrows by 1 mm. Brackets browse pieces, Tab reaches points and Insert adds one. Zoom reveals more points. **Cookie Cutter** (2026-12-16): Cut tool for any piece, Eraser, Group, Ungroup and Merge in the 2D view (`contours/slice.ts`, `picture-tools.spec.ts`); **line thickness** for any piece (`designOps.ts` `changeLineWidth`); **Push tool** (`contours/push.ts`, `pushPieces`) bends edges and lines instead of single nodes |
| W-10 | P1 | Object tree: artwork pieces as children of their stamp, rename, group, lock, hide; align/distribute for pieces | Slice 1 built: pieces under their stamp with select, rename, lock and leave-out; locks honoured by every piece edit. **Built** (2026-12-15): line up and equal gaps at the foot of the parts list; locked pieces stay and groups move as one (`screen-leftovers.spec.ts`) |
| W-11 | P1 | Restyle remaining dialogs on tokens; custom shape library | **Restyle built** with W-15 (2026-12-15). Custom shape library: separate work |
| W-12 | P2 | Rulers, saved layouts, shortcut editor, artwork presets, accessibility pass, incremental kernel rebuild per piece | **Shortcuts and layouts built** (2026-12-15): one shortcut registry (`state/shortcutRegistry.ts`) read by the key dispatch, tooltips, menus and a searchable panel (`?`) where keys can be changed; named layouts in the top bar (`shortcuts.spec.ts`, `shortcutRegistry.test.ts`, `layouts.test.ts`). Labels inside the 2D view and the 3D view's empty-space menu still show default keys. **Rulers built** (2026-12-16, `ui/Rulers.tsx`). Artwork presets, the full accessibility pass and the incremental rebuild planned |
| W-13 | P0 | **Flow**: one cookie-cutter workspace that carries text, picture or shape input through editing, validation and export without modal dialogs; replaces Cookie Studio and the picture import dialog as separate screens. Built after W-05, ahead of W-06 to W-12 [O 2026-12-14] | Slices 1 and 2 built (no separate Check page: issues lead to the part); slice 3 built (Replace picture… keeps the stamp, settings, cutter and handle) |
| W-14 | P1 | **Inspector and tool rail redesign**: properties driven by what is selected (text, path, face, several objects), a categorised rail with expandable groups, a right-click menu | **Built** (S1–S6, 2026-12-15): part card with the set switches; one Cookie Cutter Studio entry; the left panel is the object list with an Add panel and one Create menu; grouped tool rail (Combine, Arrange, Build); print controls folded into one chip; one page style on every page; right-click menu and keyboard use in the object list. Inspector for text, path and face selections still planned |
| W-15 | P1 | **Visual system**: icon set, type scale, spacing and component styles applied to every screen, including the dialogs that remain (supersedes the restyle half of W-11) | **Built** (2026-12-15): system in [VISUAL_SYSTEM](../design/VISUAL_SYSTEM.md), component styles in `ui/visual.css`, every page, dialog and panel on tokens in both themes (`visual.spec.ts`, `visual.test.ts`). Left: hole icons in the object list keep one literal grey |
| W-22 | P1 | **Filament library**: every Bambu Lab filament and the major vendors' filaments with colours, and the right settings in the saved Bambu Studio project | **Built** (2026-12-15): data and its extractors (`tools/catalog`), settings source per product, printer and nozzle (`packages/catalog/src/vendors.ts`), picker (`ui/FilamentPicker.tsx`, `filament-picker.spec.ts`). Open: the standard cookie set saves shapes only, so its filament choice does not reach the file; nothing was printed |
| W-16 | P0 | **Friendly for everyone** (owner, 2026-12-15): simple mode by default, plain words, welcome screen, larger modern controls; rules in [FRIENDLY_UI](../design/FRIENDLY_UI.md) | Foundation built; screens in W-16a to W-16d |
| W-16a | P0 | Welcome screen, top bar, steps, tool rail, status bar | Built; pictures in [w16/welcome](../design/w16/welcome/) |
| W-16b | P0 | Start pages: shape, picture, photo, text | Built; the two stamp types are shown as pictures since 2026-12-15 ([pictures](../design/w16/start/)) |
| W-16c | P0 | Properties panel, object list, Add panel, 2D artwork bar | **Built** (2026-12-15): colour-coded section cards in both modes, colour codes, simple panel, parts list, Add panel and artwork bar, notes in plain words (`simple-properties.spec.ts`). Millimetres or inches built (2026-12-15, `screen-leftovers.spec.ts`); the save page too (2026-12-16). Left: `SetParts` wording in all tools and on the start pages |
| W-16d | P0 | Check, printing, export, messages | **Built** (2026-12-15), waiting for review: simple export and printer pages, plain messages with details folded, shared wording. The Check step takes its words from `state/wording.ts` (`CHECK_WORDS`, `checkSummary`), done 2026-12-19 |
| W-17 | P0 | **Pick up and place** (owner, 2026-12-15): one click carries a shape, a click puts it on any surface; snapping on the face, keep a surface (H), surface behind (B), artwork off the stamp face as a separate raised shape | **Built** (2026-12-15): `state/carry.ts`, `carryPlan.ts`, `faceSnap.ts`, `ui/CarryLayer.tsx`; tests in `carry.spec.ts`. Left: touch screens not tried |
| W-18 | P0 | True colours in 3D (owner, 2026-12-15): a surface facing up shows the chosen hex, also while selected; white light, no film filter outside photorealistic mode | Built; see change record |
| W-19 | P0 | Feels instant: shape ghost at the cursor at once, Add panel stays open for several shapes, first shape of a session as quick as later ones (compared with Layerling, see [LAYERLING](../memory/LAYERLING.md)) | **Built**: ghost in W-17, Add panel can be pinned open. Measured 2026-12-15 (Chrome, development server, 3 runs): first cookie set of a session 0.67 to 0.75 s, later ones 0.18 to 0.24 s; first box 0.11 to 0.55 s, later 0.08 s; depth change about 0.1 s. No warm-up added: it would save about half a second once |
| W-20a | P0 | Tabs at the top: Cookie Cutter, Sketch, 3D Editor; coloured, labelled tool groups in the 3D Editor (owner, 2026-12-15) | Built with W-16a; the full sketch workspace comes later |
| W-20b | P0 | One Settings window with search, plain words and a choice of tool groups (owner, 2026-12-15) | **Built** (2026-12-15), waiting for review; the gear button and the ribbon it controls come with W-16a |
| W-21 | P0 | View cube (owner, 2026-12-15): turns with the view; click a side, edge or corner; drag; home. Adapted from Layerling, credited in THIRD_PARTY_LICENSES | **Built**, with a flat view and a choice of corner, both remembered (2026-12-15, `screen-leftovers.spec.ts`) |
| W-23 | P0 | **See the filament on the model before buying or printing** (owner, 2026-12-15 and 2026-12-16): choose a filament as the part's colour in every workspace, Cookie Cutter included. **a** A switch between "All brands" and "My filaments", the stock the owner has; brand, colour and finish; taking a spool in and out of the stock, and reading a list the owner provides. **b** Matte, basic, silk and the other finishes, two-colour and gradient spools. **c** True colour is needed in the photo view only: a neutral tone curve in place of the filmic one, the finish from the product, visible layer lines, sparkle; compared with photographs of printed samples | **a done** (2026-12-17) in Cookie Cutter and the 3D Editor: `ui/FilamentChoice.tsx`, `printing/ownedFilaments.ts`; the 3D Splitter uses the same list to match a model; **b done** (CX-30, merged 2026-12-19, #154) with finish filters, swatches, height gradients and side-by-side colours in the shared filament viewport. [Evidence](../changes/2026-12-19-codex-cx-30.md). **c open**. Design in [PRINT_READY_PARTS](../design/PRINT_READY_PARTS.md) |
| W-24 | P1 | Automatic position and supports: no support, least support, strongest (owner, 2026-12-15) | **Done** (CX-33, merged 2026-12-19, #161; Best way up #157). Way up compares up to three pictures for each choice. Strongest uses four force presets. W-24b stores Off, Normal or Tree per part in schema 20 and writes Bambu object settings. Cookie parts stay fixed. [Evidence and open slicer comparison](../changes/2026-12-19-codex-cx-33.md). |
| W-25 | P1 | Split a part by hand, to fit the printer or with AI, with joints to put it back together (owner, 2026-12-15; ends the hold on split from 2026-12-14). **A tab of its own**, for parts that are larger than the printer or easier to print in pieces, after the cookie cutter phase (owner, 2026-12-16) | Designed in [PRINT_READY_PARTS](../design/PRINT_READY_PARTS.md). References: [snapsplit3d.com](https://snapsplit3d.com/), which the owner likes, and the [SnapSplit add-on for Blender](https://github.com/Betakontext/snapsplit) (GPL-3.0-or-later in its manifest: credit it if any of it is reused). **Research done** (2026-12-16): [plan and decisions](../research/charm-split-studio/00-EXECUTIVE-SUMMARY.md). Straight cuts, pegs and parts found by colour worked in experiments; curved cuts (hair) nearly solved in a test: 4 crossings of at most 0.0014 mm left on two of six figures, nothing printed |
| W-25 / CX-34 | P1 | Split at joints or by colour in one click, review the estimate, then make the parts in one undo step (owner, 2026-12-19) | **Done** (CX-34, merged 2026-12-19, #159). Joints reuse the adjustable object list. Colour groups use the filament palette and keep small marks with nearby colours. Both respect the part limit. |
| W-25 / CX-35 | P1 | Fill and connect after every Split off: hidden sides filled, tight seam, a loose connector (plug, rectangles or peg) that the object also stands on while it prints (owner S6, S7, S8, S11, 2026-12-19) | **Done** (CX-35, merged 2026-12-20, #164); CX-35b (printability, refused splits) and CX-36 (Enhance) in progress. CX-37 (automatic split plan, branch `claude/auto-split-parts`): Plan the parts, shown and changeable before cutting, judged on support on the finished surface and filament changes; joints found by shape alone. **CX-40 (next, after the flat-seat branch lands):** a tapered seat for parts that lie in the surface, eyes and areas of colour such as a belly (owner, 2026-12-20 and 2026-12-21): from the finished edge inward at about 45 degrees, then a rectangle or a peg, or tapered on to a flat end, chosen by how much of the body is left behind it for the counter cut-out; the part stands on it face up with no support touching its face, and the hole does not show beside it. A straight cut right through a figure is never planned only to print better (owner, 2026-12-21). One switch, on by default, with a connector choice per split; each part in the list says its connector and estimated support. Connector sizes NOT TESTED in print. **CX-40 built** (2026-12-21, not yet merged, [change](../changes/2026-12-21-claude-tapered-seat.md)): `packages/mesh/src/seat.ts`; Automatic gives the seat to what lies flat in the surface and to any part that would otherwise get no connector; on the owner's Squirtle both eyes and the mouth stand face up on a flat back with a support estimate of 0. Not printed, not sliced, e2e not run. |
| W-26 | P1 | **Open 3D files, with their colours and print settings** (owner, 2026-12-16: "ultimately, charm studio is designed to be an all in one place 3d model editing and printing"). Opens what others made, to change it, split it (W-25) and print it from here | **a done** (CX-32, merged 2026-12-19, #156). **c** CX-38 in progress (Codex). The 3D Editor opens STL, OBJ and 3MF as triangle parts, with units, placement, checks and optional Manifold repairs. Large meshes open before checks finish. **b?e** planned. **b** STEP, as exact shapes that can be edited like our own. **c** Colours: 3MF parts and painted areas, GLB and OBJ colours and pictures, matched to real filaments (W-22, W-23). **d** Print settings from a Bambu Studio or OrcaSlicer 3MF: printer, plates, filaments, quality, supports, and settings for one part or height; shown before they are used, and what cannot be used is named, never dropped in silence. **e** Saved again with nothing lost: opened, unchanged and saved gives the same plates, colours and settings, checked by slicing both. Meshes are never called exact shapes. Start-up G-code in a file from someone else is shown and left out unless the owner keeps it. Shapes: [PRINT_READY_PARTS](../design/PRINT_READY_PARTS.md); mesh engine and file reading: [split research](../research/charm-split-studio/06-GEOMETRY-ENGINE-ARCHITECTURE.md) |
| W-27 | P1 | **Phone version** of the Cookie Cutter tab (owner, 2026-12-15): pick a shape or type a name, choose the size, look at it in 3D, save. Finger-sized controls, one column, touch to turn and zoom. Reached over a private https link to the owner's computer (for example Tailscale), not a public site. The 3D Editor stays for larger screens | Planned, after C4. First: try the app on a real phone (speed, memory, touch), allow the private address in the preview server, and decide how projects move between devices (they stay in each browser today). Photo to cookie works only on the computer until its ChatGPT connection can be reached safely |
| W-28 | P0 | **Ready-made library**: draw, check and ship the cute designs still missing, this season first | **Done: 92 of 92 shipped** (2026-12-19). Drawn with the image model, checked by eye, every shape added through the import preview and shown in 3D within 5 s. Spooky ones removed from the list |
| W-29 | P0 | **"Will it cut?" check**: thin parts of the cookie outline marked in plain words, with a fix button. Advice only, no new standard value | **Built** (2026-12-15): necks and long thin arms of the cookie, not ordinary points (`contours/src/dough.ts`); red on the preview cookie, one fix button (`will-it-cut.spec.ts`). With the standard 2 mm edge around a picture it rarely speaks: no ready-made shape triggers it. Its 3 mm is a habit, corrected after C4 |
| W-30 | P0 | **A copied set is a set**: a duplicated cutter and handle follow the duplicated stamp, with a test | **Built** (2026-12-15, `duplicateSet.test.ts`, `copy-set.spec.ts`) |
| W-31 | P1 | **Test piece and fit choice**: print the receivers, pick the one that fits, stored per printer and filament | Planned, after C3. Needs a standard revision |
| W-32 | P1 | **Names**: six to ten friendly open fonts; a list of names to stamps that share one handle, spread over plates, one undo step | **Built** (2026-12-15, `ui/SeveralNames.tsx`, `names.spec.ts`): one cutter for a fixed cookie shape, one handle for all. Eight open fonts added the same day (`docs/FONT_LICENSES.md`) |
| W-33 | P1 | **Sizes**: one design as small, medium and large, each built new and checked | **Built** (2026-12-15, `ui/MoreSizes.tsx`, `sizes.spec.ts`): "Make more sizes" on a finished set; small, medium, large or a typed size, up to six at once; own stamp and cutter each, one handle for all |
| W-34 | P1 | **Dough helper**: thickness with pictures; "size after baking" from one measured test cookie, per recipe; off by default | Planned, after C4. Cutter height stays at the standard |
| W-35 | P1 | **Save page extras**: weight and cost, care card, true-size paper print, cookie picture. Never says "food safe" | **Done** (CX-28, merged 2026-12-19, #151). [Evidence](../changes/2026-12-19-codex-cx-28.md). No geometry change |
| W-36 | P2 | **Cut-out windows**: "press in" or "cut out" for inner shapes, with bridges | Planned, after W-34. Needs a standard revision and print tests |
| W-37 | P2 | **Dough extras**: pusher plate if the first bake shows sticking; stencil and practice cookie after W-36 | Planned |
| W-38 | P2 | **Short lessons and "My designs"**: one-action lessons; saved designs shown as pictures | **My designs built** (2026-12-16, `ui/MyDesigns.tsx`, `designs.spec.ts`): kept by themselves in the browser, open, copy, delete. Lessons: planned |
| W-39 | P2 | **Quick moves**: type a distance to move a part; a copy that repeats the last step | **Built** (2026-12-19): "Move by" under Position; "Copy again" in the right-click menu repeats the last copy's step, one undo step (`state/actions.ts` `moveBy`, `repeatCopy`; `quick-moves.spec.ts`) |
| W-40 | P1 | **One menu style**: pictures, short explanations, reasons, submenus; no tool twice under two names | Built (2026-12-16, `ui/ContextMenu.tsx`, `ui/partMenus.tsx`, `menu.spec.ts`) |
| W-60 | P0 | **Print several designs together** (owner, 2026-12-16): choose designs in My designs, open them in one window, adjust the stamps; stamps and cutters on plates of their own and in a 3MF file each; the cookie shows when you point at a stamp | **Built** (2026-12-16): `document/src/together.ts` (`joinDesigns`, `onSide`, `printing.apart`, schema 17), `ui/CookieHover.tsx`, `together.spec.ts`. Left: the files hold shapes only until the owner allows print settings for stamps and cutters; nothing printed Print settings in its files: Fast, Fine detail, Ultra fine detail or shapes only (owner, 2026-12-19, `printing/exportQuality.ts`). |
| W-62a | P1 | **Print check, analysis** (owner, 2026-12-21: support-free printing research, "printability check + fixes" first): overhangs, bridge spans and parts that start in mid-air on the exported mesh, as the part sits; advisory, changes nothing. Basis: [SUPPORT_FREE_PRINTING](../research/SUPPORT_FREE_PRINTING.md) | **Done** (merged 2026-12-21, see W-62): `packages/mesh/src/printability.ts`, `printCheckDefaults`. Not compared with a slicer |
| W-62b | P1 | **Print check, in the 3D Editor**: colour map on the part and a list of problems in Get ready to print, each with its fix | **Done** (merged 2026-12-21, see W-62) |
| W-62c | P1 | **No-support fixes** for parts made here: chamfer of overhang edges (a 45° gusset under ledges) and teardrop holes, schema 25. Cookie parts excluded | **Done** (merged 2026-12-21, PR 179). Not built: sacrificial and stacked bridge layers, modeled breakaway ribs with a gap test piece |
| W-62 | P1 | Support-free printing, a/b/c | Done: PRs 180, 181, 179 (schema 25), 185; merged 2026-12-21. Not compared with a slicer |
| CX-41 | P1 | **Tail as its own part** (owner, 2026-12-21): the tail is cut where it goes under the shell rim, tapered, with a flat floor, an end gap and one peg; changes how saved splits come out, so it uses split cleanup 5 and older recipes replay exactly. If the leftover root is not under 50 mm², it is marked "check by hand" | **Done** (merged 2026-12-22, PR 201). Not test printed; the shell rim has a small notch where the tail goes under it, and the peg is 6 mm |
| CX-42 | P1 | **No support on the shell's visible skin** after Split it for me (about 782 mm² today) | Queued: RunPod session, after CX-43 |
| CX-43 | P1 | **Eye inlay with a plug** (owner, 2026-12-21, after KitCut's hidden seam): 45° taper from the eye outline to a rounded plug (outline at 70 %, smoothed), plug 1.5 mm with a flat end, recess always deeper (end gap and wall gap), no support; cleanup 6; face %, depth and gap controls. KitCut is proprietary: idea only, none of its code | **Geometry built** (2026-12-22, branch `claude/eye-plug`, `inlayPlug` defaults). Width and depth controls in the plan. Open: the gap, and controls for a split by hand; a print test |
| CX-44 | P1 | **See-through plan view**: planned cut faces in front, orange 45 %; pegs and pockets cyan 55 % with edges; "See inside" fades the model to 25 %. CX-44b later: plugs and bars drawn too (needs their solids from the worker) | **Done** (merged 2026-12-22, PR 191), but for CX-44b |
| CX-45 | P1 | **Cut lines as dots, placed for you or by hand** (owner, 2026-12-22). a: drag, insert, delete any dot, undo; b: "Place dots for me" from the plan's loops and planes, reviewed before cutting; c: connector picker with pictures for every joint (Automatic by default and says what it chose; square, round, hex and D pegs, plug, bars, plus wedge, dovetail and a grown round pin; unfit types greyed out with the reason; preview through the model, drag on the cut face, swap sides, refuse a hole that breaks the skin, a real sliding dovetail, one push direction per pair of parts, a clear path into each hole; a new recipe value older builds refuse); d: prepare step (repair, smooth, simplify keeping colours and edges) | a: **Done** (2026-12-22, PR 200; sharp corners PR 202). b: next, branch `claude/place-dots`. c: after CX-42. d: Make lighter in PR 196. **b built** (2026-12-22, branch `claude/place-dots`): the pencil of a limb or shell in the plan opens its line as dots |
| CX-46 | P2 | **Ball joint** connector: a socket that grips, a slot so the ball snaps in, room to turn, a check that the part has room for the socket wall, a print test per filament; NOT TESTED until printed | Not started |
| CX-47 | P1 | **Magnet connector** (owner, 2026-12-22: "Yes add magnet connector as well"): round straight-walled pockets on one axis in both parts for a bought magnet chosen by size (common sizes or custom); room and glue depth from our defaults, NOT TESTED until printed per filament; the pocket is never shrunk, a face too small is greyed out with a smaller size suggested; two magnets or magnet plus peg against turning; how many to buy and a check of which way round; a swallowing warning for toys for young children; a recipe value older builds refuse | Queued: splitter worker, branch `claude/magnets-4f7572`, after CX-45c |
| CX-48 | P1 | **Limbs before small patches**: when "Parts, at most" leaves something out, the limbs keep their places | **Built** (2026-12-22, `withinRoom` in `packages/mesh/src/partPlan.ts`). Open: eyes before nameless patches |
| CX-49 | P1 | **Check before printing**: walls too thin for the nozzle, parts that overlap, and parts that cannot be pushed into place, each marked on the model and in plain words (lead's proposal 2026-12-22, after reading the guide of Claude's 3D Builds) | Proposed, after CX-42 and CX-45c |
| CX-50 | P2 | **Assembly sheet** saved with the parts: picture of each part, its filament, the order to put them together, where glue or a magnet goes (same source) | Proposed, after CX-47 |
| CX-51 | P1 | **Props of our own for parts that would fall over** (owner, 2026-12-19, asked in a side session and not queued until 2026-12-22): for each split part, as it lies on the plate, whether it stands (its centre of mass over its foot with a margin, height against width of the foot). Where not: another way up first; else a prop made with the part, a thin fin or leg down to the plate under the far end with a neck that breaks off, touching a hidden face where it can; its filament counted and said per part. A print test for the neck and its gap, per filament. Starting values in [SUPPORT_FREE_PRINTING](../research/SUPPORT_FREE_PRINTING.md) | Not started. After CX-42 |
| W-61 | P0 | **Workspaces with design tabs** (owner, 2026-12-16: "under each work space, you can have multiple tabs up top, similar to photoshop or browser tabs... the object panel should be on the right side, which leaves the left side for tools"): Cookie Cutter, 3D Editor and 3D Splitter, each with its own open designs | **Built** (2026-12-16): `state/tabs.ts`, `ui/DocTabs.tsx`, `ui/ToolPanel.tsx`, list and properties in one column (`ui/SceneTree.tsx`, `ui/PartHead.tsx`), a straight cut in the 3D Splitter (`commands.cutStraight`, `ui/CutPanel.tsx`); rules in [FRIENDLY_UI](../design/FRIENDLY_UI.md); `workspaces.spec.ts`. The rest of splitting stays W-25 |

Owner review 2026-12-14: W-01 to W-12 covered the workspace and artwork tools but not a complete overhaul of every screen or one designed flow from input to export; W-13 to W-15 add that, W-13 first.

Dependencies: W-05 before W-04 text/pictures, W-09 and W-10. Performance work (stamp rebuild 5–12 s on detailed artwork, COOKIE_PRODUCTION_PLAN 2b) limits how fast the 3D side of the split view follows an edit; the 2D side is immediate.

## 5b. W-13: one cookie-cutter flow (design)

Audit of today's path (2026-12-14): toolbar or empty state → **Cookie Studio** modal (menu of four cards) → for a shape, a second modal page; for a picture, a different modal (`ImportArtwork`, 715 lines); for text, a third (`TextEditor`) → the set appears → properties in six stacked sections (`CookieInspector`) → **Export** modal → **Printer and filaments** modal. Each modal dims and blocks the model; nothing shows where the user is in the job or what is still wrong; going back to change the start means starting again.

Design [L]:

- **Flow bar** across the top of the centre: *Start · Artwork · Cutter and handle · Check · Export*. It reads the document (the active stamp, its cutter and handle, the kernel results) and shows each step as to do, done or needing attention. Clicking a step goes there: it switches the view (Artwork → split with the stamp selected; Cutter → 3D with the cutter selected), selects the right object and, for Check, lists what is wrong with a button that selects the offending part. It can be collapsed; the choice is remembered.
- **Pages, not dialogs**: Start (shape, picture, text), picture import and text setup open as pages inside the workspace, under the top bar and flow bar, with no dimmed backdrop. The same components and test IDs are kept; only their presentation changes in the first slice. Export and printer settings become pages in the second slice.
- **One start page**: the three starting points on one page with the shape form inline (no menu-then-form step); the fourth card ("Dough stamp", a duplicate of picture import) goes.
- **Nothing is re-entered**: every step edits the same document through the existing commands, so going back to a step never rebuilds the set from scratch.

Slices: (1) flow bar with navigation and status, docked pages for Start, picture and text, start page without the menu step; (2) Check page with per-issue fixes, export and printer as pages; (3) change the starting artwork of an existing set in place (replace picture or text, keep sizes and pieces where possible).

Acceptance for slice 1: from an empty project, a shape set, a picture set and a text set are each made without a modal backdrop appearing; the flow bar shows the right step states before and after; each step button lands on the stated view and selection; all existing cookie, import and text browser tests pass unchanged.

Slice 1 as built (2026-12-14): flow bar, the three pages and the start page without a menu step. Differences from the design above: the flow bar cannot be collapsed yet; Check is a list under the bar, not a page; one existing test line changed (`cookie.spec.ts` reaches the dough stamp through the Picture tab, since its card is gone). Results in TEST_RESULTS.

Revision after the Codex review WS-03 (REVISE, 11 findings) [L]:

- **A page shields the workspace.** While a page is open no global key acts on the document (Escape closes the page), the rail, panels and views behind it are `inert`, and every launcher goes through `openPage` (`state/pages.ts`), so only one page is ever open. Undo, redo, New, Open and snapshot restore close the page first.
- **Navigation follows the keyboard-ownership rule of §7.** Artwork uses `showStamp`: the pieces being edited and their keys stay. Cutter and handle chooses an object (keys go to objects) and is disabled when the set has neither.
- **Views, changed from the first design:** Artwork needs a 2D view on screen (3D becomes split; 2D and split stay); Cutter and handle needs a 3D view on screen (2D becomes split; 3D and split stay). The view the user chose is otherwise kept.
- **Check never reports more than it knows.** Results that are behind the document are not used (every step shows building); a visible part with no geometry is an error; hidden parts (a cutter-only set's stamp) are left out; a handle is counted for a set only when that set's stamp is the only one at its level, since handles carry no reference to a stamp. A persistent handle-to-stamp link would be a schema change and is not made here.
- `activeStamp` reads a selected group as the one stamp inside it and never falls back to the only stamp for a selected cutter whose stamp is gone.
- Not fixed, recorded: the step bar scrolls sideways when it does not fit but has no compact form; Tab order inside a page is the browser's; the pages are still the old forms in a new frame (their layout is W-15).

## 6. Precision

- Internal values are IEEE doubles in mm; the UI shows up to 0.01 mm and edits the exact stored value (`NumberField`).
- 2D edits are exact arithmetic on design points (move, uniform scale, rotate); no resampling.
- Tested: typed X 3.25, Y 7.01, W 6.5 land within 1e-9 mm in the design; an Alt-drag moves by pointer distance ÷ zoom within 1e-6 mm; a 5 mm piece makes the exact solid backing + 5 mm within 0.01 mm; 3D pick → 2D lies inside the 2D piece within 0.05 mm (limit of the display mesh used for picking; the drop then uses exact arithmetic).
- Digital accuracy only. Export tolerances and FDM fit are covered by CX-07 and the P1 gates, which this work does not change.

### Measured (2026-12-14, owner's goat, 5 pieces, Chrome, one run)

- 2D drag: animation-frame intervals median 16.7 ms, worst 23.5 ms (61 frames; an earlier run had worst 16.9 ms), i.e. the main thread kept the display rate. It does not prove what each frame painted.
- Exact stamp after one piece move: 13.69 s from release to a successful exact result (11.82 s in an earlier run timed after the release) (COOKIE_PRODUCTION_PLAN 2b target 5 s). Not compared against the same edit made from the panel, so no claim about where the time goes. Benchmark: `PERF=1 npx playwright test artwork.perf`.

## 7. Decisions

- [L] Keep engine, framework and document; build views over the schema 14 design. Alternative rejected: a separate 2D document synced to 3D (two sources of truth).
- [L] The 2D view shows artwork as the cookie reads (unmirrored). The stamp mirrors it for manufacture; the mapping handles it.
- [L] Any artwork drop on a stamp targets the artwork base. Stacking artwork on artwork is expressed as a taller piece, not as placement.
- [L] The 3D viewport is never unmounted for a view switch.
- [L] View preferences are browser state, not project state (no schema change in this increment).
- [L] Dev servers read `CHARM_DEV_PORT` (or a tool-assigned `PORT`): closes CX-05 for the dev server and Playwright; preview port unchanged.
- [L] Keyboard ownership (WS-01 and WS-02 reviews): the surface used last owns the object keys (`keysTo`). A press, keyboard focus, piece selection or added piece in the 2D view gives them to the artwork editor; Delete, arrows, H, S, D, Ctrl+D and Ctrl+G then never act on 3D objects, also after Escape or with focus on a toolbar button. They return to the objects when an object is chosen in the tree or 3D view (which also lets the pieces go), or on a press in the 3D view or left panel while no piece is selected (so orbiting keeps the pieces). Piece keys run only while the artwork editor owns the keys. No key command runs during a drag; Escape abandons it; a drag is abandoned if the document changes under it.
- [L] Editing artwork makes its stamp the only selected object, so the properties panel always shows the piece.
- [L] `activeStamp` never guesses: a directly selected stamp wins over a cutter's stamp; two candidate stamps mean none.
- [L] The sketch editor keeps its light drawing surface in the dark theme until W-11 restyles it.
- [P] Fold the import dialog canvas, sketch SVG and artwork view onto one 2D canvas component (pan/zoom/pick/snap) in W-08/W-09.

## 8. Known limitations (this increment)

- A piece dragged outside the cookie outline enlarges the stamp backing (existing "backing follows the design" rule); no boundary warning yet.
- The 3D view updates after the kernel rebuild (seconds on detailed artwork), not during the drag.
- Selected pieces are not highlighted in 3D.
- "Rotate by" is relative: it shows the total turned by the field and starts from 0 after a new selection, an undo or any other edit; pieces store no absolute angle.
- Non-uniform resize, mirror and align/distribute for pieces are not built; resize keeps proportions.
- Stamps without a design show their artwork read-only with "Edit pieces separately".
- Pieces of different heights must not overlap (engine rule): an edit that would make them overlap is refused with a message. Thin rings are small click targets at low zoom; zoom in or box-select them.
- Text and pictures are outlined in a worker before they are added (status bar: "Outlining artwork…"); there is no ghost while that runs.
