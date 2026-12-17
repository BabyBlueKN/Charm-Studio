# SnapSplit3D Pro, hands-on, 2026-12-16 (demo "Tactical Hero", 288,170 tris). 4 of 2,400 quota used. Nothing exported.
- Snap Loop ("CREASE"): hover draws a yellow contour loop at the neck; one click cuts (<4 s wait). Peg auto-added. Toast: "Tight crevice seam auto-smoothed for a clean cut."
- Edit Cut (W): 17 points (15 on a second try); front yellow, hidden side pink; Plane/Curve switch; bar: Ready/N pts/+Node/Delete/Undo/Cancel/Done. Bad drag -> "4 issue(s)" + Focus + Auto-Fix. Bar widens when issues appear, so Cancel moves under the old Done position (I hit it). Done is still allowed with 1 issue; it applied, with auto-smoothing.
- Auto-Segment Default (4 quota, "6-14 parts"): progress Starting/Scanning/Segmenting/Refining seams/Finalizing, 80% at 3.0 s; finished when next checked at ~23 s. Returned 19 parts, named Part 1..19 (no semantic names). Coloured preview first, then Split Part / Split All.
- Split All: 14 pieces, one connector each, 5 segments left unsplit (Split All (6) still offered). Toast: "Cut along the parts. Some edges were left whole where three parts meet."
- Custom > Pick Region: click gives region, Spread slider 50% (keys 1/2, ±5%), Alt excludes, Enter keeps. First use ~2-4 s preparing. Keys pressed while preparing had no visible effect.

## Second Pro session, 2026-12-16 (Muay Thai Fighter demo)

Demo model: 279,994 triangles, 141 x 84.1 x 240 mm. Everything below was seen on screen in the running app. Times are read from its own progress card or bounded by our waits.

| Tool | What happened |
|---|---|
| Wave Lock (10 pieces, 2x5, tab 8 mm, 0.20 mm) | Gave 12 pieces, because loose islands become `_b` parts. Finished in under 10 s |
| Grid Split | Opened on 12 cells although the model fits the bed. Auto-Fit then correctly set 1x1x1. A 2x2 grid gave 6 parts (two `_b` islands). Labels are engraved on cut faces. Advanced: minimum piece 25 mm, rotation X/Y/Z, seam shift |
| Hollow (4.0 mm, Balanced) | 3.0 s by its own panel, 381,430 shell triangles, "material saved" 46.6 % (its figure, not checked). Cutaway view on any axis. Offers "Split with Grid / Wave Lock" next, and "Restore Solid" |
| 360 Loop, Quick Snap | Needs 3 or more points and says so. Four clicks, front and back of the wrist, gave a clean cut with a fitted peg |
| Freehand | One stroke across the waist took between 18 and 50 s. Progress stayed at 68 % and Cancel was greyed out. It also cut the second leg behind the stroke |
| Connectors | Peg (round/square, size, clearance, taper), Magnets (6x2 mm, count), Socket (depth 5.0, taper 15 %, wall 1.2, clearance 0.15, collar 0.5), Inlay (depth 2.5, taper 6 %, clearance 0.15), Snap-Lock (depth 5.5, clearance 0.15, bead 0.30), Flat not tried. Resin 0.15 / FDM 0.20 presets. Changing type rebuilt the joint in seconds |
| Double hinge (knee) | One click. Classic/Flush, printed or filament pins, max bend 110, gap 0.20. Reports middle piece and pin sizes |
| Hinge motion test | Slider bends the real part, up to 116 degrees. No collision warning was seen |
| Ball joint (neck) | One click cut the head and added ball and cup. Slotted/C-cup, modular/integrated, clearance 0.15, grip wrap 20 degrees |
| Export window | File name, STL or 3MF, one ZIP. No printer, plate, time or filament estimate in this window. Nothing was downloaded |

### AI levels on the same model

| Level | Promised | Regions | Quota | Head separate from torso? | Hair |
|---|---|---|---|---|---|
| Simple | 3-6 | 10 | 2 | No | Not separated |
| Default | 6-14 | 14 | 4 | No | Not separated |
| Detail | 15-24 | 24 | 6 | No | Several patches |
| Super Detail | 25+ | 47 | 8 | No | Several patches |

- Simple was ready within 10 s; the others within our 15-20 s waits.
- Regions follow clothing and surface areas (wraps, shorts, belt) more than body joints. Parts are numbered, not named.
- Split All on 46 regions: 33 pieces after about 40 s, with 17 regions still uncut. No explanation was visible when we looked; a short message could have been missed. Several pieces were thin scraps about the size of their pins.

### Interface problems seen

- The right toolbar moves when the connector type changes, so a second click can hit another tool (Snap-Lock became Inlay).
- Esc during the motion test switched the active tool back to Freehand.
- Merge works by dragging one region onto another; two clicks did nothing and no hint appeared. Esc afterwards discarded the merge.
- Paint: "New" makes a part, a brush paints it, Split Part cuts only that part. A rough face painted this way came off with a connector.

### Long-haired demo (Arena Ring Girl, about 280,000 triangles)

Simple 19 regions (same result twice), Default 35, Detail 51. Ponytail: one region at Simple and Default, striped at Detail. Split All at Simple: 12 pieces, 7 regions uncut.

### The owner's six figures (with the owner's permission)

OBJ without colour, about 262,000 triangles, 150 mm. Numbers: [ss3d-figures.json](../experiments/results/ss3d-figures.json).

- Good: face, hair, bow, apple, sleeves and skirt layers found without any colour.
- Full cuts often left many regions uncut, and peg holes came through the front of the skirt on figure 5 (clear holes) and figure 6 (two small breaks above the shoes). Both were checked close up.
- **Project mix-up, seen twice:** opening a new file while a cut is running puts the old model into the new project. It was saved that way and survived a reload.
- Figures 1 and 6 were reported 148 mm tall although the files are 150 mm; figure 6 also went from 73 to 87 mm deep. Probably an automatic tilt on import (inferred). No message was seen.
- Reloading the page restored the last project and its regions.

Quota used in total: 52 of 2,400. Nothing was downloaded. Cloud storage stayed at 0 B; whether the AI step sends geometry to their server was not examined.

### Same cuts as Charm's click-to-split (2026-12-17, asked for by the owner)

One private figure, 262,000 triangles, as OBJ without colour (their studio does not take GLB). Charm cut the coloured original of 714,000 triangles, so times and the finding of objects are not like for like. Nothing exported, 6 quota used.

| Object | SnapSplit3D | Charm (`cutObject`) |
|---|---|---|
| Something held in both hands | Picked whole with one click; "The parts could not be cut apart" in three tries (two as found by Detail and one as picked) | One solid, 8 s |
| Forearm | Picked with one click; nothing was split after more than 12 s, message not seen | Both arms, 8 s |
| Eye | The click took the whole face (no colour in the file) | One inlay, 7 s |
| Bow | Two halves, each a part with a peg | One part with its band, 11 s; no peg |
| Head | Off at the neck with a smooth round edge and a peg | Not a click yet; a straight cut does it |
| Split All at Detail | 7 pieces in under 30 s, 16 regions left whole ("would not close cleanly", "where three parts meet") | No such button |

Seen from the pictures only: their finished edges are smoother than ours where a part ends in one simple ring, and every joint gets a peg. Ours can cut objects that touch in several places. No part of either was sliced or printed.
