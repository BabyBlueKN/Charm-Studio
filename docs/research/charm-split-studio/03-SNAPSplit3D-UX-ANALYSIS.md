# 03. SnapSplit3D: hands-on UX analysis

Used on 2026-12-16: free studio, then Pro (paid by the owner). Three demo figures and, with the owner's permission, the owner's own six figures. 52 of 2,400 quota used. No file exported, no code or network traffic examined. Their terms forbid reverse engineering and scraping; we kept to normal use. Raw Pro log: [notes/snapsplit3d-pro-observed.md](notes/snapsplit3d-pro-observed.md).

## Observed

| Step | What happened |
|---|---|
| Plane Cut (free) | Choosing the tool does not start it; a drag turns the camera until "Draw Cut" is pressed. One drag then cuts at once, without a preview. **The plane also cut off a forearm** |
| After any cut | Pegs appear by themselves; parts get colours; connector tools appear beside the model; scale, hollow, grid and wave lock until cuts are undone |
| Snap Loop (Pro) | Hovering the neck draws a yellow loop; **one click cuts**. Message: "Tight crevice seam auto-smoothed for a clean cut" |
| Edit Cut (Pro) | 15 to 17 points, yellow in front and pink behind. Live "Ready", or "4 issue(s)" with Focus and Auto-Fix. The bar widens when issues appear, so Cancel slides under the pointer: we hit it by mistake |
| Auto-Segment Default (Pro, 4 quota) | 80% at 3.0 s; done when checked about 20 s later. **19 parts, although the level says 6-14**, named "Part 1" to "Part 19". Shown as colours first; nothing is cut yet |
| Split All (Pro) | 14 pieces with one peg each. **5 parts stayed uncut**: "Some edges were left whole where three parts meet" |
| Pick Region (Pro) | One click selects an area; a Spread slider grows or shrinks it; Alt excludes; Enter keeps |
| 360 Loop | Points all round the limb, then Enter: a clean wrist with a fitted peg |
| Freehand | Cut a second leg behind the stroke; 18 to 50 s at "68 %" with Cancel greyed out |
| Grid, Wave Lock | Live coloured preview; labels engraved; first grid proposal was 12 cells for a model that already fits |
| Hollow | 3.0 s by its own panel, with a cutaway view |
| Connectors | Peg, magnets, socket, inlay, snap-lock rebuilt in seconds when switched; resin 0.15 / FDM 0.20 presets |
| Hinge, ball joint | One click each; a slider bends the hinge in place |
| Export window | STL or 3MF in a ZIP. No printer, plates, time or filament in that window |

Not tried: the Flat connector, a real download, cloud projects.

### AI on real figures

| Figure | Regions at "Simple, 3-6 parts" | Pieces after Split All | Left uncut |
|---|---|---|---|
| 1 | 15 | not seen finished at 72 s | |
| 2 | 14 | 7 | 7 |
| 3 (long braid) | 17 | 4 | 13 |
| 4 | 19 | 7 | 12 |
| 5 | 26 | 6 | 20 |
| 6 | 8 | 9 | 0 |

Finding regions works well, even without colour. **Cutting them is the weak half.** On demo models the levels gave 10, 14, 24 and 47 regions, and a higher level was not better: it cut a ponytail into stripes. Full log: [notes](notes/snapsplit3d-pro-observed.md).

## Why it feels easy

1. **Point, see, click.** The result is visible on hover.
2. **Sensible result without settings**, including the peg.
3. **The tool comes to the cut**: connector choices appear next to it.
4. **AI proposes colours, not cuts.** Mistakes cost nothing.
5. A moving picture explains every tool, and shortcuts stay on screen.

## Where Charm can be better

| Weakness seen | Charm rule |
|---|---|
| Plane hits parts you did not mean | Highlight every ring the plane crosses; cut only the chosen ones |
| Plane cut happens without preview | Always preview, then "Cut here" |
| Segments have no names | Names from the assistant, editable |
| Size locked after the first cut | Size stays editable; cuts are recomputed |
| Buttons move under the pointer | Fixed button positions |
| Three parts meeting fails | Cut in order, pairwise; say which border failed (see [06](06-GEOMETRY-ENGINE-ARCHITECTURE.md)) |
| No reason to prefer one split | Compare plans by time, filament and supports |
| Opening a file during a cut mixed two projects, twice | Every job carries its project id and version; late results are dropped |
| Peg holes came through the skirt front | Check wall depth before placing a joint; otherwise a smaller joint or plain face |
| Model apparently tilted on import without a message | Never move, turn or scale silently |
| Long cut with Cancel greyed out | Cancel always works; real progress per part |
| Esc threw away a merge and changed tools | Esc leaves the tool; undo is separate |
| Build plate hid the model from below | Plate turns transparent from below |

Not to copy: their layout, icons, wording, colours, animations or demo models. Snap-on-hover and node editing are general interaction ideas, built here from our own design.

## Was Pro worth buying?

It was not needed to choose the architecture. It did show where the paid product is weak on the owner's own figures, and that changed our order of work: reliable cutting first, more AI later. Every paid cutting, joint and AI tool we needed to compare has now been tried, so **nothing further in this plan needs Pro**.
