# Friendly for everyone

Owner direction, 2026-12-15: the app must look polished and modern, and must be designed for people who are not technical. This page is the rule for every screen (roadmap W-16). It wins over older design notes where they disagree. [VISUAL_SYSTEM](VISUAL_SYSTEM.md) has the tokens.

**Who we design for:** someone who bakes cookies for a birthday, has a printer, and has never used CAD. They should go from opening the app to a finished cutter and stamp without help, a manual or a search. The expert tools stay, one click away.

## Rules

1. **Show the cookie, not the machine.** Pictures of shapes, cookies and results come before numbers and settings.
2. **One clear next step.** Every screen has one main button, and it says what happens: "Make my cookie cutter", not "Apply".
3. **Good without settings.** The defaults already make a good set. Settings are for changing it, never needed to finish.
4. **Say it in plain words.** Use the word list below. If a baker would not say it, do not show it in simple mode. American spelling: color, center, gray (`npm run lint` checks it).
5. **Labels on buttons.** In simple mode an icon alone is allowed only for undo, redo, close and delete, with a tooltip.
6. **Less at once.** At most about seven choices in view, the everyday ones on top. In a properties panel the rest follows open below them and is reached by scrolling, never behind a "More settings" button (owner, 2026-12-24). In a window or a step with one main button the rest may be behind "More options", closed by default.
7. **Say what is wrong and how to fix it.** A problem names the thing, why it matters and offers a button that fixes it when the app can. No codes or engine messages; those go under "Details".
8. **Nothing is scary.** Undo always works and says so. Ask only before something that cannot be undone.
9. **Big enough.** Text at least 12 px and normally 13 or more, controls 32 px high, main actions 44 px.
10. **Honest.** Simpler words never hide a limit. If a fit or a print has not been tested, simple mode says so in plain words.
11. **Little to scroll, little to read** (owner, 2026-12-23; W-69).
   - A sentence stays in sight only when it is a warning, a fault and what to do, a result with numbers, what blocks the next step, a cost one chooses by, or a limit that changes what to do now. An explanation goes behind the "?" (`ui/HelpMark.tsx`, the only help mark, never text on hover alone). What the label says already goes away. A fault or a warning is never hidden; a long one is a few words with the rest behind "?".
   - Label, control and value stand in one row. Shorten the label before the letters. Buttons never wrap, with wide letters (Verdana) either.
   - One scrolling area to a panel, its main button always in view. What is rarely changed stands last; a list that can grow long is folded, with its value in the title. Tools that act on what is chosen (Copy, Delete, Group, Ungroup) are on the toolbar on the left, values in the panel. At 1440 x 900 a panel does not scroll when it opens; at 1024 x 768 it is at most one and a half times its height. `e2e/panel-heights.spec.ts` holds the heights.

## Two modes

`state/uiMode.ts`: `useSimple()` in components, `setUiMode()` to switch. Simple is the default. "All tools" shows everything. The mode changes only what is shown: never the document, never an export, never a default size. A feature someone has already used on a part stays visible on that part in simple mode.

| Area | Simple | All tools adds |
|---|---|---|
| Top bar | Project name, new, open, save, undo, redo, Create, 3D / 2D / both, help, Export, switch to all tools | Layouts, rendering, detail level, view menu, printer, theme |
| Tool rail | Move, turn, resize, copy, delete, with labels | Sketch tools, measure, workplane, place on face, and any group hidden from the bar |
| Status bar | Saved or not, problems found, selected size, "working…" | Units, grid, drop target, offset, cursor, timings |
| Properties | Name, picture of the part, edit artwork, parts in the set, size, height | Walls, drafts, clearances, transforms, features, colour, materials |
| Add panel | Cookie shapes, text, picture | Basic solids |
| Start pages | Pick, size, make | Cutter profile, tracing thresholds, tolerances |
| Printing and export | Which printer, "Save for printing" | Plates, filaments, strategies, STL and STEP |

Hidden controls keep their values. Where a hidden value matters to the result, simple mode says so in one line with a link to it.

## Words

| Do not say | Say |
|---|---|
| Debossing / embossing stamp | Stamp that presses the picture in / that makes the picture stand out |
| Stamp footprint, longest side | Cookie size |
| Backing, backing thickness | Stamp thickness |
| Raised height, relief | How deep the picture presses |
| Regions, entities, contours | Pieces |
| Outline, silhouette | Cookie shape |
| Role: solid / hole | Solid / cut-out |
| Handle recess, socket | Hole for the handle |
| DuoLock, ears, parking holes | Lock the stamp to the cutter, lock holes |
| Workplane, build plate | The surface you build on |
| Transform, rotate | Move, turn |
| Duplicate | Copy |
| Group, ungroup | Join, split up |
| Align, min / centre / max | Line up, left / middle / right |
| Fit, fit all | Zoom to the part, show everything |
| Kernel ready / busy | Ready / Working… |
| Geometry valid / problem | No problems found / 1 thing to fix |
| Autosaved to IndexedDB | Saved on this computer |
| Threshold, smoothing | Detail: less / more |
| Minimum feature, thin region | Too thin to print |
| 3MF, export | Save for printing (the file type goes in small text) |
| Sketch (the window) | Draw a shape, the drawing |
| Extrude, depth | Pull it up, how high |
| Revolve | Spin it round |
| Fillet (of a drawn corner), arc | Round; curve |
| Artwork inside a drawn edge | Pressed by the stamp |
| Draft (of a drawing), symmetric | Slanted sides; half up, half down |
| Constraint, dimension | Rule, size |
| Horizontal, vertical, equal, perpendicular, tangent | Level, upright, same size, square corner, smooth join |
| Construction line | Helper line |
| Degrees of freedom | The drawing can still change in 4 ways (under More only) |
| Taper (of a joint), taper joint | Slides in |
| Auto, Automatic (of a joint) | Best for this part |
| Twist lock: geometry only, print on hold | Twist-lock handle: not yet tested in print |

Names in the engine, files and tests keep their technical terms; only what is shown changes. The same thing has the same name on every screen.

## Look

Warm light neutrals, one blue accent, soft 12 px corners, generous space, and one shadow level per surface. Cards for choices, plain rows for settings, no boxes inside boxes. Real thumbnails instead of icons when there is a shape to show. Motion is short (120 to 180 ms), only to show where something went, and off with `prefers-reduced-motion`. Every screen works in both themes, at 1024 × 768 and up, by keyboard, and passes WCAG AA contrast.

## On a phone

A window narrower than 768 px, or a phone on its side, opens the phone page for cookies. Its menu leads to the computer layout, which must work there too (`apps/web/src/phone/small.css`, class `on-phone`; [before and after](phone/before-after.jpg)):

- The tabs are at the bottom, the Printers too, with the way back to the phone page beside them. Nothing floats over a button.
- The model has the whole width, and what belongs to it is below. One thing scrolls, never sideways; only the rows of tiles, steps and open designs may slide. The main button stays in sight.
- 44 px for everything a finger must hit. No words about keys or the mouse.
- `e2e/phone-tabs.spec.ts` checks every tab from 320 x 568 to 430 x 932 and at 812 x 375. A new page or tool is added there.

## Done means

- Someone who has never seen the screen can say what it is for and what to press next, from a screenshot.
- No word from the left column of the list is visible in simple mode.
- Everything still reachable in "All tools", and the existing tests for it pass.
- A browser test walks the screen as a first-time user, in simple mode.

## Workspaces, design tabs and panels (owner, 2026-12-16; W-61)

The owner asked for several designs open as tabs under each workspace, "similar to photoshop or browser tabs", tools on the left, and the objects on the right with a "seamless and intuitive" way from choosing one to its properties. This replaces the four tabs and the ribbon of 2026-12-15. Where this page says "simple mode" read Cookie Cutter and 3D Splitter, and "All tools" the 3D Editor.

| Workspace | Left: tools | Under the tabs |
|---|---|---|
| Cookie Cutter (first, the default) | Add, Move, Turn, Resize, Copy, Delete, Handles | The steps, from choosing a cookie to saving for printing |
| 3D Imagine, Edit | A panel as wide as that of every other step, each tool with its name: Add, Open, the change tools, shapes, Text, Sketch; the other groups are a line each and open under it. "Hide names" makes it one slim column; a design with a stamp starts with that | Nothing; the cookie cutter steps only for those who ask for them |
| 3D Splitter | Cut, Move, Turn, Copy, Delete | Nothing |

**Beside the workspaces.** Print (W-65), the Inventory (W-71) and, only where printers were added, Printers (W-85, [PRINTER_LINK.md](PRINTER_LINK.md)). They have no designs of their own.

**Places inside a workspace.** Handles (Cookie Cutter) and Sketch (3D Editor) open from the tools, fill the window under the bars, and have a way back. The workspace's name and its design tabs also go back.

**Design tabs** (`state/tabs.ts`, `ui/DocTabs.tsx`). Each workspace has its own row. A tab keeps its design, undo steps, selection, file and view. New and Open use a tab of their own, so they never ask about changes. Closing a tab leaves the design in My designs; only when the browser cannot keep it does the app ask. The row comes back after a reload, without the older undo steps. A workspace with nothing open takes along the design on screen; one design can be open in two workspaces, and it is the same design.

**Right side: from a part to its properties.** One column. The list of parts is on top, as high as its rows need; the properties of the chosen part are right under it, with a header in the colour of the chosen row that stays in sight while the rest scrolls. Choosing a part in the 3D view shows its row; pointing at a row lights up the part. Enter goes from a row to its properties, Escape back. The line between the two can be dragged, and a double-click makes it automatic again. Nothing about a part is ever on the left.

**The 3D Editor is for making and editing 3D models** (owner, 2026-12-24), and looks like that at first sight. An empty design shows the plate and a card: "Open a 3D file" as the main button, then the basic shapes, Text and Sketch. Open is also the second tool, the first entry of Create and in the empty object list, and a file can be dropped anywhere in the tab. The cookie cutter steps are off (Layouts, in View, brings them back). 2D and Split are there only with a stamp; without one the tab shows 3D, whatever was chosen before (`state/shownView.ts`). The object list and the properties are one column, the panel of the Cookie Cutter (`ui/CookiePanel.tsx`): the list on top, its height dragged, the properties below; each can be hidden.

**The slim tools** (`ui/ToolPanel.tsx`): 52 px wide, pictures only except Add and Open; pointing at one or going to it by key shows its name and key at once. What is used most is a button of its own; Combine, Copies, Edges and Arrange are a button with a small corner mark that shows their tools, with names, beside the column. A tool that is on is filled, a group that is open is outlined. All of it fits 1280 x 720 without scrolling. "Show names" at the foot, and in Settings, brings back the wider tools below.

**Tool groups of the 3D Editor with names** (`state/ribbon.ts`): each a rounded box with its name above in the group's colour; the name folds it. Colour marks the group only, icons stay neutral, and every button has a word. Settings chooses the groups and their order; a hidden group is one button at the end. What changes only the view is one button in the top bar. Tools that cannot be used now are dimmed and say why on hover.

**3D Splitter** shows only what works, and its start page says what comes later. A Charm design gets a straight cut through a part, in three directions, at a typed or dragged place.

**3D models in the Splitter** (`apps/web/src/split`). "Open a 3D model" is the one main button of the start page; a file can also be dropped there, and models opened before are listed under it. A model fills the window in a tab of its own: the 3D view with the Together–Apart slider at its foot, and on the right Size, Cut straight and the parts. Size asks for the height when the file has no usable one. The cut is aimed with three directions, a slider or a drawn line; a red line shows it on the surface and each place it goes through lights up and can be left whole, in the picture or in the list. After a cut the parts stand a little apart. Undo, Redo and the main button in the top bar ("Save the parts") belong to the model while it is in view.

**Settings** (`state/settingsUi.ts`): one window from the gear at the top right. Sections down the left, a search box above them, one plain sentence under every option, changes at once. Only options that work are listed. Existing dialogs keep their content and are linked from here, not copied. Reset for one section, and all settings to a file and back.
