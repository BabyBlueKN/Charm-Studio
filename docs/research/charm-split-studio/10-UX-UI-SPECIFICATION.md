# 10. Screens and interaction

Follows [FRIENDLY_UI](../../design/FRIENDLY_UI.md), which wins over this page. Own design: no SnapSplit3D layout, icons, words or colours.

**Place:** tab *3D Editor*, group **Split**. It opens a workspace around the selected part; "Done" returns. The brief asked for a left tool rail; the owner's later rule is tabs with labelled groups, so the rail exists only inside this workspace.

## Simple mode: pictures first

```
+----------------------------------------------------------------------------+
| < Back   Split "My figure"                       Undo  Redo     [ Help ]    |
+----------------------------------------------------------------------------+
| How do you want to split it?                                                |
| +-----------+ +-----------+ +-----------+ +-----------+ +-----------+       |
| | picture   | | picture   | | picture   | | picture   | | picture   |       |
| | By colour | | By shape  | | Fit my    | | Print     | | I'll cut  |       |
| | 6 colours | | hair, arms| | printer   | | better    | | it myself |       |
| +-----------+ +-----------+ +-----------+ +-----------+ +-----------+       |
|                                                                             |
|                  Your model fits the A1 as it is. No split needed for size. |
+----------------------------------------------------------------------------+
```

## Workspace

```
+------+----------------------------------------------+----------------------+
| Pick |                                              | Hair                 |
| Cut  |          3D view                             | Colour  [yellow v]   |
| Draw |   coloured parts, seams as lines             | Joint   [2 pegs  v]  |
| Seam |                                              | Gap     0.15 per side|
| Find |                                              |         not tested   |
|parts |                                              | [ Lay flat ]         |
| Fit  |                                              | More options >       |
| Joint|                                              +----------------------+
|      |                                              | Parts (6)            |
|      |  ( Together ----o---- Apart )                | o Hair       v lock  |
|      |                                              | o Face       v       |
|      |                                              | ! Crown: 1 to fix    |
+------+----------------------------------------------+----------------------+
| 1 thing to fix: the crown is thinner than 1.2 mm [Show] [Join to hair]      |
|                                          [ Split into 6 parts ]             |
+----------------------------------------------------------------------------+
```

| Tool in the brief | Simple | All tools |
|---|---|---|
| Select | Pick | |
| Manual Cut | Cut | exact position, several planes |
| Draw Cut | Draw | edit points, plane or curve |
| Snap to Seam | Seam | strength of snapping |
| AI Segment, Split by Colour | Find parts | brush, grow, smooth, detail level |
| Fit to Printer | Fit | grid, jigsaw edge, labels |
| Add Connector | Joint | all types and values |
| Optimize Print, Repair, Measure | as cards or offers when needed | own buttons |

Buttons **never move** when the selection changes.

**Added 2026-12-16** from the look at other splitters ([20](20-OTHER-SPLITTERS-AND-IDEAS.md)): the cut surface is shown before cutting, one line says what to do next, and now and after stand side by side.

## Comparing plans

```
+----------------+----------------+----------------+----------------+
| As it is       | Best balance * | Least support  | Fewest parts   |
| [picture]      | [picture]      | [picture]      | [picture]      |
| 1 part         | 4 parts        | 6 parts        | 2 parts        |
| 1 h 34         | about 1 h 10   | about 1 h 15   | about 1 h 25   |
| 34 g, support  | 31 g, none     | 31 g, none     | 33 g, little   |
| Bambu estimate | Our estimate   | Our estimate   | Our estimate   |
|                | 3 pegs, 2 glue | ...            | ...            |
+----------------+----------------+----------------+----------------+
   [ Check the best three with Bambu Studio ]        [ Use this one ]
```
Numbers are illustrations. "As it is" is always shown. Every time carries its label.

## How a cut behaves

```mermaid
stateDiagram-v2
  [*] --> Ready
  Ready --> Aiming: choose Cut, Draw or Seam
  Aiming --> Preview: line or loop complete
  Preview --> Preview: move, edit points, choose limbs
  Preview --> Problem: check fails
  Problem --> Preview: fix or drag
  Preview --> Cutting: "Cut here"
  Cutting --> Ready: done, one undo step
  Cutting --> Preview: Cancel, always possible
  Aiming --> Ready: Esc
  Preview --> Ready: Esc, nothing changed
```

- Choosing a tool starts it at once. Dragging on the model draws; dragging on empty space turns the view.
- Preview shows **every** limb the cut touches. Chosen ones are bright; click to add or leave out.
- "Seam": a loop appears under the pointer. Click keeps it as a preview, it does not cut.
- "Find parts" only colours the model. Nothing is cut until "Split into N parts".
- After a cut: joints placed, parts drawn slightly apart.
- Esc leaves the tool and discards only the unfinished action. Undo is separate.
- Long work shows which part is being cut, "3 of 6", and a Cancel that works within 1 s.

## Words

| Do not say | Say |
|---|---|
| Segment, segmentation | Find parts |
| Plane cut | Cut straight |
| Seam loop | Seam |
| Clearance, tolerance | Gap |
| Connector, tenon | Joint, peg |
| Non-manifold, self-intersection | This spot is tangled |
| Boolean failed | This cut did not work here |
| Purge, flush | Filament lost when changing colour |

## Messages

| Case | Text | Button |
|---|---|---|
| Already fits | "Your model fits as it is." | Split anyway |
| Cut would break | "The line crosses itself here." | Show / Straighten |
| Wall too thin for a joint | "Too thin for a peg here. Glue works." | Use glue |
| Some borders failed | "5 of 6 parts are ready. The crown could not be cut free." | Show / Join to hair |
| Size doubtful | "This model is 1.9 mm tall. What size should it be?" | size field |
| No assistant connected | "Parts are numbered. Click a name to change it." | |

Accessibility: every action by keyboard, colours never the only sign (numbers and names too), focus visible, targets 32 px or more, main button 44 px, reduced motion respected.

**Done when** a first-time user, from a screenshot, can say what to press next, and a browser test walks both figures and a box through the flow.
