# 09. Joints between parts

Sources and formulas: [notes/fabrication-algorithms.md](notes/fabrication-algorithms.md). **No value here has been printed by us.** Until the test piece is printed and measured, the app labels every size "not tested".

## Which joint when

| Joint | Use for | Main limit | Phase |
|---|---|---|---|
| Plain face | Glue only; large flat cuts | No alignment | 4 |
| Round pegs (2 or more) | Most cuts | One peg alone can turn | 4 |
| Key or D-shaped peg | Small cuts with room for one | Direction matters | 4 |
| Loose peg (dowel) | Stronger than a printed-on peg, as it prints lying down | One more part | 4 |
| Magnet pocket | Parts taken off often | Polarity; glue | 4 |
| Dovetail | Slide-together parts | Needs a free sliding direction | 4 |
| Wave or jigsaw edge | Big flat parts | Not for curved skin | 7 |
| Contour socket | Head into hair, foot into shoe | Needs wall all round | 9 |
| Inlay | Eyes, badges, colour spots | Shallow | 9 |
| Snap-lock, snap-fit | Removable parts | Material strain | 9 |
| Screw, heat-set insert | Strong service joints | Hardware | 9 |
| Double hinge, ball joint | Posable figures | Wear; needs print tests | 9 |
| User-defined | Any closed cutter pair from the library | Same checks as the rest | 9 |

## Start values (0.4 mm nozzle)

Clearance is **per side**. The app shows both: "0.15 mm per side, 0.30 mm on the diameter".

| Case | Per side | Confidence |
|---|---|---|
| PLA peg, glued | 0.10-0.15 | medium |
| PLA sliding | 0.15-0.25 | medium |
| PETG, ABS | add 0.05 | folklore |
| TPU | about 0.3 | no data |
| Hinge printed in place | 0.2-0.3 | medium |
| Ball joint | 0.3-0.5 | folklore |
| Press fit | 0 to 0.05 tight | low |
| Magnet pocket, on the diameter | +0.1-0.2 | folklore |
| Cut faces themselves | **0** | glue gap should stay under 0.15 |

- Peg 4 mm or thicker, 1.5 to 2 times its diameter long in each part; hole 0.3-0.5 mm deeper.
- A 5 mm peg breaks at roughly 118 N printed upright and 236 N lying down (arithmetic from published strengths, not a test).
- Dovetail sides 10-15 degrees (folklore).
- Snap arm: deflection `y = C * strain * length^2 / thickness`; strain up to 1-1.5 % for PLA, 2 % for PETG (low confidence).
- First-layer bulge: chamfer holes and peg ends by 0.3 mm or compensate 0.15 mm.

All in `packages/defaults/src/split.ts`, per material, never in components.

**No visible gap, yet it fits:** cut faces touch at zero distance; clearance exists only inside the joint. The seam is hidden in a crease where possible.

## Automatic placement

```
face   = inner cut face (with holes)
sites  = grid on face, 1 mm, where distance to the edge >= radius + wall
for s in sites: depthA, depthB = free distance along the pull direction, both parts
keep s if min(depth) >= needed length + wall           // prevents holes through the skin
choose the pair that spreads furthest; one differs in size or shape
if no pair fits: one keyed peg -> shorter peg -> loose small peg -> plain face, and say why
check: peg inside solid, hole leaves wall >= minimum, no meeting with other joints or cuts
name parts inside the joint: engraved number, 0.4 mm deep, never on visible skin
```

The depth test matters: in SnapSplit3D, peg holes came through the skirt of two of the owner's six figures ([03](03-SNAPSplit3D-UX-ANALYSIS.md)).

Wall: at least 1.2 mm (three 0.4 mm lines), 2 mm preferred. Direction: the pull direction of the cut, not simply the face normal.

## Checks before "fits"

1. Both parts closed, one shell each.
2. Parts overlap in assembled position: 0 mm³ beyond numeric noise.
3. Smallest measured distance inside the joint equals the clearance, within 0.02 mm.
4. Straight pull: move the part out in steps; no collision. Otherwise say "cannot be taken apart this way".
5. An order exists in which all parts go together.
6. Hinges and balls: sweep the range in 5-degree steps and mark collisions.

## Test piece

One small plate per printer, nozzle and material: pegs at 0.05 to 0.30 per side in 0.05 steps, one magnet pocket row, one dovetail. The user picks the peg that fits best; the app stores value, printer, nozzle, filament, layer height and date. Only that combination then says "tested by you".
