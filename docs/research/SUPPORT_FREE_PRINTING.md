# Support-free printing, breakaway supports and export presets

Research only. Written 2026-12-21 (Claude, lead) from a web research report requested by the owner. Charm facts are from the code at main `f7730a9`. Numbers marked *lead default* are engineering starting points, not measured: they need a test print before anyone calls them right.

Owner brief, 2026-12-21: avoid supports that touch the finished outside and avoid the slicer's own supports; the best support is none (bridging, splitting, print orientation). Custom supports or clever part placement belong in the 3D Editor. Exports should offer presets: strength, speed (height ranges), quality (variable layer height, ironing) and balanced.

## 1. What Charm already has

| Research item | In Charm | Where |
|---|---|---|
| Orientation for least support or strength | Way up: No support / Least support / Strongest | `packages/mesh/src/wayUp.ts`, `ui/WayUpPanel.tsx` |
| Split and join | Exact cut, pegs, dovetails, connectors, split by colour or at joints | W-25, `packages/mesh`, `commands.cutStraight` |
| Height ranges (fine layers only where needed) | Fine detail quality, last 5 mm of the cutter fine | `printing/exportQuality.ts`, `layer_config_ranges.xml` |
| Speed / quality presets | Fast, Fine detail, Ultra fine detail, Shapes only | `EXPORT_QUALITIES` |
| Ironing, seam, brim ears | Per part | `printExtras` (schema 22, 23) |
| Slicer supports on/off/tree | Per part | `withPartSupports` |

## 2. What is missing (the work)

1. **Print check** (W-62a, b): show overhangs, long bridges and parts that start in mid-air, as the part sits. Rules: a surface leaning more than about 45° from vertical needs support (a rule of thumb; well-cooled printers manage 50–60°); a bridge only works if both ends are held and the head crosses in one move; about 10 mm is the commonly quoted safe span.
2. **No-support fixes** (W-62c and later):
   - Chamfer, not fillet, on downward edges. A fillet starts almost flat, so its lowest part is still an overhang; a 45° chamfer prints all the way. Under a ledge, a chamfer on the inside corner becomes a self-supporting gusset.
   - Teardrop holes for horizontal holes: the crown of a round hole is a 90° overhang, a 45° point is not. A flat top with a short bridge keeps a pin seat rounder.
   - Downward counterbores and pockets: either a one-layer sacrificial skin that is pushed out afterwards, or stacked bridges (layer 1 bridges across the pocket leaving a slot, layer 2 bridges across the slot, then the round hole starts). Orca has `counterbore_hole_bridging`, but only for round holes; Charm can model it for any pocket shape, such as a letter.
   - Split when cosmetic faces point both ways (a stamp with its handle).
3. **Modeled breakaway supports** (later): thin ribs only on faces nobody sees. Starting values from guides and forums, not a controlled test: rib 0.8–1.2 mm thick; vertical gap one layer for PLA, two layers for PETG; 0.4–0.8 mm side gap; ribs 3–6 mm apart across the bridge direction (*lead default*); a notch just under the top so it snaps. The gap must sit on the real layer grid (first layer + n × layer height, recomputed when a height range changes the layer), or a one-layer gap becomes zero (welded) or two (sagging). A printed gap coupon should set the real value per printer and filament.
4. **Support blockers** (Orca research item 2): block slicer support over every visible or working face, so turning slicer support on can never mark them.
5. **Strength preset** (later, non-cookie parts only, owner 2026-12-21). Tested levers, mostly from CNC Kitchen's single-lab tests:
   - Walls matter more than infill. In an equal-weight hook test, 5 walls with 10 % infill held about 22 % more than 2 walls with 42 %.
   - Layers no thicker than half the nozzle. Strength peaked near 0.15 mm on a 0.4 nozzle and halved at 0.3 mm.
   - Wide inner lines. Layer adhesion rose up to about 150 % line width.
   - Hotter within the filament's range, and a moderate flow cap, since layer strength fell as volumetric flow rose.
   - Load along the layers, never across them.
   - For small solid parts hit hard: Maker's Muse's OrcaSlicer recipe of 100 % concentric fill, alternate extra wall, 0.4 mm walls and 0.8 mm inner solid lines. It was proven in combat-robot use, not in a lab.
   - Staggered ("brick") layers gave +10–14 % but only with about 110 % flow on inner walls; without it, parts broke earlier.
6. **Quality preset**: Bambu/Orca store variable layer height per object. Charm uses height ranges instead, which are deterministic and already verified in Bambu Studio. PrusaSlicer does not combine variable layer height with organic supports.

Cookie parts keep R23.5 throughout: flange down and edge up for cutters, picture up for stamps, the standard's walls, infill and no supports.

## 3. Cautions

- Every value above is a starting point until a part is sliced and printed; follow AGENTS rule 8.
- Bambu and Orca 3MF settings keys are documented only by their source code. Check them with a sliced round trip.
- Food contact: the geometry or print check never makes a part food-safe (AGENTS rule 9).

## Sources

- Maker's Muse, [designing out supports](https://youtu.be/RPijCjz9G1w): content reconstructed from third-party citations ([Hackaday](https://hackaday.com/2022/12/05/designing-to-remove-supports/), [Prusa forum](https://forum.prusa3d.com/forum/prusaslicer/i-need-help-controlling-supports-in-my-design/)); the video itself could not be opened.
- Maker's Muse, [strong settings in OrcaSlicer 2.3.2](https://youtu.be/c7CI6yBTKMc), as reported by [3Druck](https://3druck.com/en/diy/robust-3d-printed-parts-from-pla-youtuber-shows-slicer-trick-for-resilient-components-13156608/) and [Hackaday](https://hackaday.com/2026/04/25/).
- [CNC Kitchen blog](https://www.cnckitchen.com/blog) (layer height, line width, temperature, flow, annealing, heated chamber) and [Hackaday on staggered perimeters](https://hackaday.com/2025/06/01/testing-brick-layers-in-orcaslicer-with-staggered-perimeters/).
- [Stacked bridges](https://github.com/MarkusReichart/solidcraft-stacked-bridges), [sacrificial bridge](https://hackaday.com/2017/10/17/sacrificial-bridge-avoids-3d-printed-supports/), [Orca bridging settings](https://github.com/OrcaSlicer/OrcaSlicer_WIKI/blob/main/print_settings/quality/quality_settings_bridging.md).
- [Designing your own supports in CAD](https://dreaming3d.net/blogs/news/stop-fighting-your-slicer-design-your-own-supports-in-cad), [UltiMaker forum on custom support gaps](https://community.ultimaker.com/topic/11299-air-gap-requirement-for-custom-supports/).
- [Tweaker-3 auto-orientation](https://github.com/ChristophSchranz/Tweaker-3/blob/master/MeshTweaker.py), [PrusaSlicer 3MF reader](https://github.com/prusa3d/PrusaSlicer/blob/c6fa06579f3b808e7e42abd3816a9cc33b683aa4/src/libslic3r/Format/3mf.cpp), [Prusa variable layer height](https://help.prusa3d.com/article/variable-layer-height-function_1750).
