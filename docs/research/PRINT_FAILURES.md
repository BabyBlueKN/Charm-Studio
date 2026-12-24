# Print failures, settings and repeatable results for home FDM printing

Research only, no code and no settings changed. Written 2026-12-24 for Charm Studio. Printers considered: Bambu Lab A1 and X2D, 0.4 and 0.2 mm nozzles, sliced in Bambu Studio. Filaments: Bambu PLA Basic, Matte, Silk, Tough+; PETG (Basic, HF, Translucent); clear PCTG. Plates: textured and smooth PEI. Products: cookie cutters and stamps (thin walls, fine raised lines), figures split by colour and joined with pegs, small multi-colour parts, sometimes printed one object after another.

**How to read it.** Every statement carries one of three marks:

- **[M] measured**: someone printed and measured, with numbers.
- **[D] documented**: stated by the maker of the printer, slicer or filament, or read from the profiles installed with Bambu Studio.
- **[O] opinion**: forum reports, guides without measurements, or our own reasoning.

"(1 source)" means the number was found in one place only. Sources are numbered S1 to S37 in the last section, each with a link and its date where the page showed one. Advice ages: slicer facts are for **Bambu Studio 02.09.02.65 with profile set 02.09.00.89**, read on 2026-12-24.

What is already written elsewhere is not repeated: the strength levers (walls before infill, layers under half the nozzle, wide inner lines) and the no-support rules are in `docs/research/SUPPORT_FREE_PRINTING.md`, the slicer features in `docs/research/ORCA_SLICER_2.5.4.md`, and what the Print page does in `docs/design/PRINT_WORKSPACE.md`.

## 1. The findings that matter most

1. **Most failures have three causes, in this order: a plate that is not clean, the wrong plate type chosen in the slicer, and damp filament.** Bambu states that three basic steps (wash the plate, level the bed, check that the nozzle is seated) settle about 80 % of sticking and warping failures [D, S6, 1 source]. On a textured PEI plate the printer lowers the nozzle by 0.04 mm; a file sliced for another plate prints the first layer too high and, for PLA, up to 30 °C too cold [D, S6, S7].
2. **Wash the textured plate with dish soap and water, not with alcohol.** Bambu says alcohol may only spread the grease in the texture; the soap must hold no oil or moisturiser; never acetone [D, S8].
3. **On a 0.2 mm nozzle the filament's flow limit sets the speed, not the speed setting.** The installed profiles allow 2 mm³/s for PLA and 1 mm³/s for PETG on the A1, and on the X2D 2 mm³/s on the direct nozzle but only 0.5 mm³/s on the second (Bowden) nozzle [D, S1]. That is about 90 mm/s for PLA at 0.10 mm layers, 45 mm/s for PETG and 23 mm/s on the X2D's second nozzle (computed). A colour change flushes at that same flow [D, S10], so one change of 300 mm³ takes about 2.5 minutes on a 0.2 nozzle against 15 seconds on a 0.4 (computed).
4. **Silk and Matte PLA are much weaker across the layers than Basic or Tough+.** Bambu's own profiles give an impact strength across layers of 13.8 for Basic and Tough+, 6.6 for Matte and 4.6 for Silk; PETG Basic 13.6, PETG HF 10.6, PETG Translucent 7.2 [D, S1, 1 source]. A peg printed standing in Silk or Matte breaks at a third to a half of the load.
5. **Uneven gloss comes from uneven speed.** Slow stretches come out glossier; it shows most on Silk and on shiny PETG [D, S4, S5]. Short layers slow down for cooling, overhangs slow down by rule. The cure is an outer wall speed close to the slowest speed the part needs anyway, or more copies on the plate so that no layer is short [D, S4].
6. **Printed holes come out small, outsides nearly right.** Bambu's built-in correction for round holes adds between 0.09 and 0.22 mm to the diameter and moves round outsides by at most 0.035 mm (our reading of the profile values) [D, S1, S14]. Dry filament fits looser, damp filament tighter [D, S14]. A fit tuned on one filament does not carry to another [D, S13].
7. **Settings alone move sizes by tenths of a millimetre.** On one desktop printer the same 70 mm length came out between 0.05 and 0.50 mm short across nine settings [M, S28, 1 source with numbers]. About ±0.1 mm is the figure commonly quoted for a tuned printer; it was not found measured for these printers [O]. Fits with 0.05 to 0.15 mm of clearance are therefore inside the spread and can only be settled by a printed coupon for each printer, nozzle and filament.
8. **Elephant's foot is under-corrected on the A1 by default.** The A1 profiles pull the first layer in by 0.075 mm, the X2D profiles by 0.15 mm [D, S1]; Prusa names about 0.2 mm as usual for a 0.4 nozzle [D, S26]. Any mating edge that lies on the plate (a recess mouth, a hole, a peg foot) is the place where fits bind first.
9. **Clear parts need the opposite of normal settings**, and two independent sources agree: thin layers (0.10 to 0.12 mm), wide lines (0.5 mm), one wall, no top or bottom shell, all lines in one direction, 15 to 20 mm/s, fan off, slightly more flow, bone-dry filament [D, S15; M, S19]. The price is five to ten times the print time, swollen sizes and a rough top [M, S19].
10. **Flushing dominates multi-colour waste and time; where the changes are matters.** The prime tower must reach the highest layer with a change; turning a part so the changes lie low cut the tower by about 40 % in Bambu's example [D, S10, 1 source]. Our own slices showed 230 of 549 g thrown away on a real figure (PRINT_WORKSPACE).

## 2. What the installed Bambu profiles say

Read from the system profiles of Bambu Studio 02.09.02.65 (profile set 02.09.00.89), with inheritance resolved [D, S1]. These are the starting points for every proposal below.

### 2.1 Filaments, 0.4 mm nozzle

| Filament | Nozzle °C (range) | Bed °C, textured or smooth PEI | Fan min to max % | Max flow mm³/s | Slow down below s per layer | Flow ratio | Strength across layers |
|---|---|---|---|---|---|---|---|
| PLA Basic, A1 | 220 (190 to 240) | 65 | 60 to 80 | 21 | 6 | 0.98 | 13.8 |
| PLA Basic, X2D | 220 | 55 | 100 | 21 (40 high flow) | 4 | 0.98 | 13.8 |
| PLA Matte, A1 | 220 (190 to 240) | 65 | 60 to 80 | 22 | 6 | 0.98 | 6.6 |
| PLA Silk, A1 | 230 (190 to 240) | 65 | 60 to 80 | 12 | 8 | 0.98 | 4.6 |
| PLA Tough+, A1 | 245 (220 to 250) | 65 | 90 to 100 | 18 | 8 | 0.98 | 13.8 |
| PLA Tough+, X2D | 245 | 55 | 100 | 21 | 8 | 1.008 | 13.8 |
| PETG Basic, A1 | 245 (230 to 270) | 70 | 30 to 50 | 13 | 12 | 0.94 | 13.6 |
| PETG HF, A1 | 230 first, 240 after (230 to 270) | 70 | 30 to 50 | 18 | 7 | 0.94 | 10.6 |
| PETG Translucent, A1 | 250 first, 245 after | 70 | 10 to 30 | 6 | 8 | 0.95 | 7.2 |
| Generic PCTG, A1 and X2D | 255 (240 to 270) | 70 | 10 to 40 | 6 | 12 | 0.95 | 10 (general value) |
| Generic PETG, A1 | 255 (220 to 270) | 80 | 40 to 90 | 8 | 12 | 0.95 | 10 |

Further facts from the same files:

- **Plates.** PETG and PCTG have no Cool Plate temperature (0 = not allowed). PLA Silk and Generic PCTG have no Supertack temperature. PLA runs 10 °C hotter on the A1's bed than on the X2D's (65 against 55 °C).
- **Cooling.** PLA switches the fan on after 1 layer, PETG and PCTG after 3. Overhangs get 100 % fan for PLA from 50 % overhang; PETG from 10 % overhang at 50 to 100 %.
- **Shrinkage** is set to 100 % (no correction) in every profile above.
- **Drying** values in the profiles: PLA 45 or 55 °C for 12 h, PETG and PCTG 65 or 55 °C for 12 h, depending on the dryer.
- **Long retraction before the cut** (less flushing) is switched on for PLA Basic, Matte and Tough+ on the A1 (18 mm), not for Silk.
- **No preset exists for PCTG with a 0.2 mm nozzle**, on either printer. Bambu's filament table calls PETG Translucent "not compatible" with 0.2 mm [D, S2], although profile files for it exist with a flow limit of 1 mm³/s (A1) [D, S1]: the two disagree.
- **0.2 mm nozzle flow limits:** PLA 2 mm³/s (A1 and the X2D's direct nozzle), 0.5 mm³/s on the X2D's Bowden nozzle; PETG 1 mm³/s on the A1.

### 2.2 Process profiles

| Setting | 0.20 Standard, A1 0.4 | 0.16 High Quality, A1 0.4 | 0.08 Extra Fine, A1 0.4 | 0.10 Standard, A1 0.2 | 0.08 High Quality, A1 0.2 | 0.20 Standard, X2D 0.4 |
|---|---|---|---|---|---|---|
| First layer height mm | 0.20 | 0.20 | 0.20 | 0.10 | 0.10 | 0.20 |
| Line width, outer wall mm | 0.42 | 0.42 | 0.42 | 0.22 | 0.22 | 0.42 |
| Walls | 2 | 2 | 2 | 4 | 4 | 2 |
| Top layers and least thickness | 5, 1.0 mm | 6, 1.0 mm | 9, 0.8 mm | 7, 0.8 mm | 7, 0.8 mm | 5, 1.0 mm |
| Infill | 15 % grid | 15 % gyroid | 15 % grid | 15 % grid | 15 % gyroid | 15 % grid |
| Outer wall mm/s | 200 | 60 | 200 | 120 | 60 | 200 |
| Inner wall mm/s | 300 | 150 | 350 | 150 | 150 | 300 |
| Top surface mm/s | 200 | 150 | 200 | 150 | 150 | 200 |
| First layer walls, fill mm/s | 50, 105 | 50, 105 | 50, 105 | 16, 28 | 16, 28 | 50, 105 |
| Outer wall acceleration mm/s² | 5000 | 2000 | 5000 | 5000 | 2000 | 5000 |
| Elephant foot compensation mm | 0.075 | 0.075 | 0.075 | 0.075 | 0.075 | 0.15 |
| Support angle, top gap | 30°, 0.20 | 25°, 0.16 | 15°, 0.08 | 30°, 0.10 | 30°, 0.08 | 30°, 0.20 |

Common to all: wall generator **classic**, seam **aligned**, no scarf seam, no ironing (prepared values 10 % flow, 0.15 mm spacing, 30 mm/s), XY hole and contour compensation 0, round-hole correction off, avoid crossing walls off, brim 5 mm when used, slicing resolution 0.012 mm, tree support, prime tower on (35 mm wide), print sequence by layer, slow-down for overhangs on. Small-perimeter speed is 50 % but its threshold is 0, so by our reading it never applies (to verify in the slicer).

Layer height limits of the machines: 0.08 to 0.28 mm for 0.4 mm, 0.04 to 0.14 mm for 0.2 mm. Z-hop 0.4 mm, "Auto Lift". Room for the head when printing object by object: 73 mm around a part and 25 mm under the rod on the A1; 60 mm, 32.8 mm and 133 mm under the lid on the X2D.

### 2.3 What the flow limit allows (computed from 2.1 and 2.2)

Speed ceiling ≈ flow limit ÷ (line width × layer height). Real ceilings are a few per cent higher, because a line has rounded sides.

| Filament and nozzle | Layer mm | Ceiling mm/s | Against the profile's outer wall speed |
|---|---|---|---|
| PLA Basic, 0.4 | 0.20 | 250 | 200: not limited |
| PLA Tough+, 0.4, A1 | 0.20 | 214 | 200: not limited |
| PLA Silk, 0.4 | 0.20 | 143 | 200: limited by flow |
| PETG HF, 0.4, A1 | 0.20 | 214 | not limited |
| PETG Basic, 0.4, A1 | 0.20 | 155 | limited |
| PETG Translucent, PCTG, 0.4 | 0.20 | 71 | limited |
| PLA, 0.2 | 0.10 | 91 | 120: limited |
| PLA, 0.2 | 0.06 | 152 | not limited |
| PETG, 0.2, A1 | 0.10 | 45 | limited |
| PLA, 0.2, X2D Bowden nozzle | 0.10 | 23 | limited |

So a print-time estimate for a 0.2 mm nozzle or for clear filament cannot be improved by raising speeds; only thinner layers, fewer walls or a larger nozzle change it.

## 3. Failures

For each: how to recognise it, the usual causes in order of likelihood for this set-up, what to try first, and what the fix costs.

### 3.1 First layer does not stick

- **Recognise:** lines that curl up behind the nozzle, corners loose after a few layers, a part that slides away, bare patches where a fingerprint was.
- **Causes:** (1) grease or dust on the plate; (2) wrong plate type in the slicer, so the bed is too cold and on textured PEI the nozzle is 0.04 mm too high; (3) levelling skipped or done with a dirty nozzle tip; (4) first layer too fast for a small contact area; (5) a worn plate [D, S6, S7; 5 is O].
- **Try first:** wash the plate with dish soap and warm water, dry it, touch only the edges; check the plate type; keep "bed levelling" on for every print [D, S7, S8]. Water running off in a film means clean, in beads means greasy [D, S8].
- **Then:** brim or brim ears; bed +5 to 10 °C [D, S6]; glue only where the table asks for it: PLA on the engineering plate, and as a release layer for PETG on smooth PEI [D, S2, S7, S33].
- **Cost:** washing costs minutes. A brim costs under a gram and a trimmed edge on the bottom face.

### 3.2 Warping (corners lift)

- **Recognise:** corners curl up during the print; often a horizontal line shows on the side where the nozzle hit the lifted layer [D, S6].
- **Causes:** (1) plate not clean; (2) large flat area or solid (100 %) infill, which shrink more [D, S6]; (3) draught or a cold room on an open printer; (4) too much fan for PETG; (5) sharp corners. Risk by material, highest first: PC, PA, ABS, ASA, PETG, PLA [D, S6].
- **Try first:** clean plate, bed +5 to 10 °C, brim ears on the corners [D, S6].
- **Then:** round the corners in the design; split a large flat part; for PETG keep the fan at the profile's low values.
- **Cost:** ears leave small marks on the bottom edge. A hotter bed makes elephant's foot worse.
- **Note:** very slight warping looks like an extrusion fault on walls and tops and is easily taken for one [D, S6].

### 3.3 Elephant's foot (first layers wider than the rest)

- **Recognise:** a small flare at the bottom edge; holes on the plate are tight at the mouth; two parts do not sit flush.
- **Causes:** (1) the first layer is pressed into the plate by design, more so on textured PEI [D, S7, S26]; (2) the compensation is small: 0.075 mm on the A1, 0.15 mm on the X2D [D, S1], against about 0.2 mm that Prusa calls usual [D, S26]; (3) a bed hotter than the filament's softening point keeps the lowest layers soft: 65 °C on the A1 for PLA, whose profile gives 45 °C as softening point [D for the values, O for the effect].
- **Try first:** a 0.3 to 0.4 mm chamfer on every bottom edge that has to fit something. It costs nothing and does not depend on the slicer [O].
- **Then:** measure the flare on a coupon and raise the compensation in steps of 0.05 mm. Too much and a brim no longer joins the part, and thin first-layer lines thin out [D, S26].
- **Cost:** none in time or grams. Wrong values spoil the bottom edge.

### 3.4 Stringing and oozing

- **Recognise:** hairs between separate parts of a layer, small blobs where the nozzle arrives.
- **Causes:** (1) damp filament, by far the first for PETG and PCTG [D, S5, S23; M visual, S21]; (2) many separate islands and long moves through the air [D, S5]; (3) nozzle too hot for the speed actually reached [D, S5]; (4) a worn or wrongly declared nozzle [D, S5]; (5) retraction too short.
- **Try first:** dry the filament; put parts closer together; print islands one object after another where the height allows [D, S5, S9].
- **Then:** "Avoid crossing walls" [D, S5]; nozzle 5 to 10 °C cooler, at the price of weaker layers; retraction up to 1.2 to 1.5 mm, never over 2 mm, which clogs [D, S5].
- **Cost:** drying 8 to 12 h. Avoiding walls adds travel time. A cooler nozzle lowers layer strength.

### 3.5 Blobs and scars at the seam

- **Recognise:** a vertical line of small bumps or dents where each layer starts and ends; pimples scattered over the surface when the seam is random.
- **Causes:** (1) the seam lies on a smooth round face, where it cannot hide [D, S11]; (2) pressure in the nozzle not matched to the filament (flow dynamics not calibrated for this filament or nozzle) [D, S16]; (3) damp filament; (4) many objects on the plate, so the nozzle arrives with a drop [D, S5].
- **Try first:** put the seam on a sharp corner or at the back, or paint it; never "random" on a show face: Bambu itself says random leaves pimples [D, S11].
- **Then:** scarf seam for round parts (in Bambu Studio since 1.9, per filament since 1.10) [D, S11]; three walls; a slower and slightly hotter outer wall; fewer parts per plate [D, S5]. User reports on scarf seams are mixed, including more strings [O, S36].
- **Cost:** none for placement. A slower outer wall adds time.

### 3.6 Wide layer steps on shallow tops

- **Recognise:** contour lines like a map on domes, cheeks and shoulders.
- **Cause:** geometry. Step width = layer height ÷ tan(slope). At 10° from flat, 0.20 mm layers give steps 1.1 mm wide; 0.12 mm gives 0.7 mm; 0.08 mm gives 0.45 mm (computed).
- **Try first:** turn the part so the shallow face stands steeper (Charm's 45° way for domes); then fine layers only over the height where the slope is shallow (height ranges, or Bambu Studio's variable layer height).
- **Not a cure:** ironing. It works on flat tops only and can make curved tops worse [D, S17].
- **Cost:** time rises in proportion to the number of layers in that zone only. With several filaments on one plate all parts get the same layers (BAMBU_COMPATIBILITY), so fine layers there cost every part.

### 3.7 Gaps or ridges in top faces

- **Recognise:** small holes or a quilted look over sparse infill; on solid parts raised ridges and a rough, overfilled top.
- **Causes:** (1) too few top layers over sparse infill: the profiles ask for 0.8 to 1.0 mm [D, S1]; (2) flow too low from a part-clogged nozzle or a dirty extruder: clean before calibrating anything [D, S5]; (3) nozzle size in the slicer not the one fitted [D, S5]; (4) on 100 % solid parts the opposite: every small surplus of flow adds up layer by layer and ends as ridges [O].
- **Try first:** check the nozzle size and that the top is at least 0.8 mm; for Bambu filament keep the profile's flow ratio [D, S5].
- **Then:** a flow-rate test for other brands, judged by eye and finger on the top of a small tile, not by measuring a wall [D, S25]; slower top surface; ironing on flat show faces.
- **Cost:** ironing adds much time on large faces, presses on the part and can clog at its very low flow [D, S17].

### 3.8 Thin walls and fine lines that break up

- **Recognise:** raised lines with gaps, dots missing, a cutting edge that is a row of beads, letters with closed counters.
- **Causes:** (1) the feature is narrower than one line and the classic wall generator leaves it out or fills it with tiny dabs; the Arachne generator varies the line width for exactly this case [D, S27]; (2) the layer is so short that it is printed soft on soft [D, S4]; (3) first-layer compensation thins a line that starts on the plate [D, S26]; (4) damp filament; (5) on a 0.2 mm nozzle a partial clog.
- **Try first:** Arachne (the cookie standard already asks for it); design lines at least one nozzle width wide at the crown, two lines where they must be strong; several copies or a companion part on the plate so that no layer is too short.
- **Then:** slower outer walls for the detail zone; a 0.2 mm nozzle for lines under 0.4 mm.
- **Cost:** a 0.2 mm nozzle multiplies print time (four times the lines, a tenth of the flow).

### 3.9 Weak layer bonding (parts split along layers)

- **Recognise:** a peg or thin wall snaps cleanly between two layers.
- **Causes:** (1) the load pulls the layers apart: a matter of how the part lies; (2) a filament that is weak across layers: Silk and Matte PLA, PETG Translucent [D, S1]; (3) printed too cold or too fast for the nozzle to melt it [D, S5]; (4) too much fan [D, S5; M, S19]; (5) thick layers (over half the nozzle) [M, SUPPORT_FREE_PRINTING].
- **Try first:** lay the part so the load runs along the layers; make pegs in Basic or Tough+ rather than Silk or Matte.
- **Then:** more walls; the upper part of the temperature range; less fan where no overhang needs it. In CNC Kitchen's PETG test, layer strength rose from 65 % to 75 % of the flat strength with slow, hot printing without fan, and to over 80 % in one variant [M, S19, 1 source].
- **Cost:** less fan worsens overhangs and small tips.

### 3.10 Ringing (ripples after corners)

- **Recognise:** faint echoes of an edge or a letter on the face next to it.
- **Causes:** (1) the printer stands on something that sways; (2) belts loose [D, S6]; (3) high outer-wall acceleration: 5000 mm/s² in the standard profiles, 2000 in High Quality [D, S1]; (4) on the A1 a heavy or tall part moves with the bed. On CoreXY printers such as the X2D a regular 2 mm pattern is the belt teeth and is worst near 120 mm/s on the outer wall [D, S5].
- **Try first:** a firm table; the printer's own vibration calibration after moving it.
- **Then:** a High Quality profile for show faces.
- **Cost:** High Quality profiles take clearly longer (outer wall 60 against 200 mm/s).

### 3.11 Layer shift

- **Recognise:** everything above one height is offset sideways.
- **Causes:** (1) the nozzle hit something: a curled overhang, a lifted corner, a blob, a part that came loose [D, S6]; (2) something blocked the movement: cable, spool, waste pile; (3) loose belts [D, S6]; (4) speed or acceleration too high for a heavy part on a moving bed.
- **Try first:** find what was hit and fix that (warping, curling, adhesion); clear the space around the printer.
- **Then:** belt tension by the maker's guide; 20 to 30 % less speed and acceleration for tall parts [D, S6].
- **Cost:** time only.

### 3.12 Drooping overhangs and bridges

- **Recognise:** rough, hanging loops on undersides; a bridge that sags or tears.
- **Causes:** (1) the angle or span is beyond what prints in air; (2) the plastic stays soft too long: too hot, too little fan, too fast [D, S5]; (3) bridge too fast with too little flow (tears) or too slow with too much (sags) [D, S5].
- **Try first:** turn or split the part; chamfer instead of round off downward edges (SUPPORT_FREE_PRINTING).
- **Then:** keep "slow down for overhangs"; more fan and a slightly cooler nozzle; support.
- **Cost:** slow overhangs change the gloss there [D, S4]; support costs grams, time and marks.

### 3.13 Support marks

- **Recognise:** a rough, dull or scarred face where support touched.
- **Causes:** (1) support under a face that shows; (2) the gap between support and part is one layer by default (0.08 to 0.20 mm): tight gaps fuse, wide gaps droop [D, S1]; (3) dense support roofs.
- **Try first:** lay the part so that support touches hidden faces only (Charm's "Best looking"), or split there.
- **Then:** block support on show faces; a support filament on the X2D's second nozzle; a larger top gap for PETG.
- **Cost:** turning may add support elsewhere; a second filament adds changes.

### 3.14 Parts knocked over or wobbling

- **Recognise:** a tall part lies beside its place and the rest is spaghetti; or a wavy surface near the top.
- **Causes:** (1) small contact area for the height; (2) the nozzle catches a curled edge; (3) infill patterns that cross within one layer (grid, triangles) build bumps the nozzle clips [D, S6]: grid is the default of the standard profiles [D, S1]; (4) speed and vibration; (5) travel across the part when many parts print layer by layer.
- **Try first:** brim; a pattern that does not cross itself (gyroid); 20 to 30 % less speed and acceleration [D, S6].
- **Then:** a simple support as a stay [D, S6]; print lying down; avoid crossing walls.
- **Cost:** a brim to trim; time.

### 3.15 Clogs and under-extrusion

- **Recognise:** thin, missing or dotted lines; clicking from the extruder; a top face with gaps everywhere.
- **Causes:** (1) drag on the filament: tangled spool, bent tube, dirty extruder gears [D, S5]; (2) demand above what the nozzle melts: too fast or too cold [D, S5]; (3) particles in the nozzle after filled filaments; wood, marble, carbon-fibre and glow filaments are not for a 0.2 mm nozzle [D, S2, S5]; (4) heat creep during long, very slow, low-flow moves such as ironing [D, S17]; (5) retraction over 2 mm [D, S5]; (6) missing material only at corners: pressure setting wrong, recalibrate flow dynamics [D, S5, S16].
- **Try first:** check the filament path and spool; a cold pull or the maker's cleaning routine; then, and only then, calibrate [D, S5].
- **Cost:** a spare nozzle is cheaper than a lost day.

### 3.16 Wet filament

- **Recognise:** popping or hissing, steam, bubbles in the line, a rough or pitted surface, sudden stringing, a nozzle that collects plastic (PETG) [D, S3, S5, S23].
- **Who suffers:** PETG and PCTG most, PLA least. In a one-week test with spools left on a desk, in a garden and under water, all still printed; PLA was nearly unaffected, PETG worst; the visible fault was stringing and a pitted surface, worst where the print slows down [M visual, S21].
- **Try first:** dry (section 5.2), then keep sealed with desiccant.
- **Cost:** 8 to 12 h per spool, no filament.
- **Unsettled:** whether damp filament weakens the part. The test above saw no loss but describes no strength measurement; a filament maker says layers get weak and brittle [D, S23].

### 3.17 Colour bleeding and purge

- **Recognise:** a tint of the old colour in the first lines after a change; dark showing through thin light walls.
- **Causes:** (1) flush volume too small for this colour pair: dark to light needs most [D, S10]; (2) no priming before the part: when printing object by object there is no prime tower (BAMBU_COMPATIBILITY); (3) light, slightly see-through filament over dark, in thin walls [O].
- **Try first:** keep Bambu's computed volumes for dark-to-light pairs; put the dark colour inside or underneath by design; more walls in the light colour.
- **To save waste:** fewer changes (colours by height, one colour per plate, alike colours merged); flush into infill or into support, which works only when printing by layer; a lower flush multiplier, tested on a small piece before trusting it; changes low on the part so the tower stays short [D, S10].
- **Cost:** flushing is paid in grams and minutes at every change; on a 0.2 mm nozzle mainly in minutes (section 1, point 3).

### 3.18 Wrong sizes and tight holes

See section 6. In short: holes small, outsides close, the first layer wide, damp filament tighter.

### 3.19 Tall thin parts

- **Recognise:** wavy or leaning tops, a soft and shapeless tip, the part knocked over.
- **Causes:** (1) layers so short that the plastic has no time to set; the slicer then slows down (below 4 to 12 s per layer depending on filament [D, S1]), which changes the gloss [D, S4]; (2) the part sways; (3) small footing.
- **Try first:** two or more of them at once, or a companion part of the same height; brim.
- **Then:** lay it down and split; a stay of support [D, S6]; thinner layers near the tip.
- **Cost:** a second copy costs its grams; lying down moves the layer lines.

### 3.20 Printing one object after another

- **What it gives:** fewer strings between parts, and one failed part usually does not spoil the others [D, S9].
- **What goes wrong:** (1) parts too close or too tall: every part needs 73 mm (A1) or 60 mm (X2D) of room and, if another is printed after it in the same row, must stay under 25 mm (A1) or 32.8 mm (X2D) [D, S1, S9]; (2) each part prints alone, so layers are short: slow-downs, gloss bands and soft tips appear that the same parts printed together would not have [D, S4]; (3) no prime tower: the first lines after a colour change go into the part (BAMBU_COMPATIBILITY); (4) flush into infill or support does nothing (BAMBU_COMPATIBILITY); (5) a part that comes loose can be dragged into the next.
- **Try first:** let the app or the slicer check the room; put the tallest part last; use it for short, sturdy parts, not for needles.
- **Cost:** fewer parts fit a plate.

## 4. Settings

The rule that runs through this section: **start from Bambu's profile for the exact filament, printer, nozzle and plate, and change one thing for one reason.** For Bambu's own filaments the maker advises against changing the flow ratio at all [D, S5].

### 4.1 By filament

| Filament | Bambu's starting point (0.4 mm, A1) | Proposed change, and for what | Evidence |
|---|---|---|---|
| **PLA Basic** | 220 °C, bed 65 °C, fan 60 to 80 %, 21 mm³/s | None in general. For show faces: steady outer wall at 60 to 100 mm/s (High Quality profile). For strength: nothing beyond walls and lay | D S1, S4 |
| **PLA Matte** | as Basic, 22 mm³/s | Same as Basic. No standing pegs or thin snap parts: half the strength across layers. Keep the outer wall speed even; gloss bands are plain on matte | D S1, S4 |
| **PLA Silk** | 230 °C, 12 mm³/s, slow-down below 8 s | Outer wall at or below 60 mm/s, steady: Silk shows speed changes most. No layers of 0.08 mm at speed. No pegs, clips or cutters: weakest across layers. Not on the Supertack plate | D S1, S2, S4 |
| **PLA Tough+** | 245 °C (220 to 250), fan 90 to 100 %, 18 mm³/s, slow-down below 8 s | None to start. If it strings after drying: 5 to 10 °C cooler, knowing layers get weaker. Fits must be tested in this filament; it prints 25 °C hotter than Basic | D S1, S5 |
| **PETG HF** | 230 °C first layer, 240 after; bed 70 °C; fan 30 to 50 %; 18 mm³/s; flow 0.94 | Dry before use. Keep flow between 0.93 and 0.96. Never the Cool Plate. Glue as a release layer on smooth PEI. Let the plate cool before taking parts off | D S1, S2, S5, S7, S33 |
| **PETG Basic** | 245 °C, 13 mm³/s, slow-down below 12 s | As HF; slower by its flow limit | D S1 |
| **PETG Translucent, clear PCTG** | 245 to 255 °C, bed 70 °C, fan 10 to 40 %, 6 mm³/s | For clear faces the recipe of 4.4. Dry every time. 0.4 mm nozzle or larger: no PCTG preset for 0.2 mm exists | D S1, S2, S15; M S19 |

On the X2D the same filaments run with bed 55 °C for PLA, fan 100 % for PLA, and higher flow limits on high-flow nozzles; the changes proposed are the same.

### 4.2 By nozzle

| | 0.4 mm | 0.2 mm |
|---|---|---|
| Layer height range | 0.08 to 0.28 mm | 0.04 to 0.14 mm |
| Line width | 0.42 mm | 0.22 mm |
| First layer | 0.20 mm at 50 mm/s | 0.10 mm at 16 mm/s (A1), 20 to 40 (X2D) |
| Walls in the profile | 2 | 4 |
| Flow limit, PLA | 12 to 22 mm³/s | 2 mm³/s (0.5 on the X2D's Bowden nozzle) |
| Good for | everything; fits; clear parts; speed | raised lines and letters under 0.4 mm, tiny parts |
| Watch | lines under 0.4 mm | time (about four times the lines at a tenth of the flow), colour changes (minutes each), clogs, no filled or glow filaments, first layer needs a very clean plate |

A finer nozzle gives finer detail in the plane. It does not by itself give truer sizes: those come from shrinkage, flow and the first layer (section 6) [O].

### 4.3 Setting by setting

| Setting | Bambu's start | Proposed | Matters most for |
|---|---|---|---|
| **Temperature** | per filament, table 2.1 | Leave. Upper range for strength, lower for strings and overhangs; never both | strength, strings |
| **Cooling** | PLA 60 to 100 %, PETG 30 to 50 %, clear 10 to 40 % | Leave. Less fan only for strength parts without overhangs and for clear parts | overhangs, small parts, strength |
| **Speed** | outer wall 200 (Standard), 60 (High Quality) | For looks, the outer wall near the slowest speed the part reaches anyway [D, S4]. On CoreXY avoid an outer wall near 120 mm/s [D, S5] | looks |
| **Flow limit** | per filament | Leave for Bambu filament. For other brands measure once and set 10 to 20 % below the result [D, S24] | reliability |
| **First layer** | 0.20 mm (0.10 on 0.2), 50 mm/s walls | 30 mm/s for small or thin footprints; clean plate before any setting | adhesion |
| **Walls** | 2 (0.4), 4 (0.2) | 3 for seam quality and strength [D, S5]; more only where load is | strength, seam |
| **Top layers** | 5 to 9, at least 0.8 to 1.0 mm | Keep the thickness rule when changing layer height | looks |
| **Seam** | aligned, gap 15 % of the nozzle [D, S11] | On a sharp corner or at the back; scarf on round show faces after a test | looks |
| **Ironing** | off; 10 % flow, 0.15 mm, 30 mm/s | Flat show tops only. Not on small footprints (it pushes) and not on curved tops [D, S17] | looks |
| **Layer height** | 0.20 (0.4), 0.10 (0.2) | 0.12 to 0.16 mm as the fine choice on 0.4 mm; 0.08 mm only slowly: at speed Bambu reports a fish-scale surface [D, S4] | looks |
| **Variable layers** | off | Fine layers only where slopes are shallow or detail sits (height ranges) | looks, time |
| **Wall generator** | classic | Arachne for thin walls, lines and text [D, S27] | small detail |
| **Infill pattern** | grid | Gyroid for tall or thin parts: no crossings within a layer [D, S6] | reliability |
| **Avoid crossing walls** | off | On for parts with many islands and for PETG [D, S5]; users report it does not always hold [O, S36] | strings, scars |
| **Elephant foot** | 0.075 (A1), 0.15 (X2D) | From a coupon; chamfer mating edges in the design | fits |
| **XY hole and contour** | 0 | From a coupon, per filament, after shrinkage and flow are settled [D, S13] | fits |
| **Drying** | 45 to 65 °C, 8 to 12 h | Section 5.2 | everything for PETG, PCTG |
| **Plate and glue** | textured PEI | Section 5.3 | adhesion, bottom face |

What matters most, in order:

- **Looks:** how the part lies; even outer-wall speed; layer height where slopes are shallow; seam place; dry filament; a clean plate (it prints the bottom face).
- **Strength:** how the part lies; the filament (Silk and Matte are weak across layers); walls before infill; upper temperature range and less fan; layers under half the nozzle.
- **Exact size:** the same filament, dryness and profile as the coupon; the first layer (chamfer and compensation); hole allowance; shrinkage for long parts.
- **Small parts:** enough time per layer (more copies); a brim; a slow first layer; no crossing infill.

### 4.4 Clear parts (PETG Translucent, PCTG)

Two independent sources give nearly the same recipe [D, S15; M, S19], and a third agrees on the tool path [O, S22]:

| | Bambu's wiki (0.4 mm nozzle) | CNC Kitchen's test (PETG, 2022) |
|---|---|---|
| Layer height | 0.10 mm | 0.12 mm |
| Line width | 0.5 mm | 0.5 mm |
| Walls, shells | 1 wall, no top or bottom shell | 1 wall, none |
| Infill | 100 %, direction 0° or 90° | 100 %, all lines parallel |
| Speed | 20 mm/s | 15 mm/s |
| Fan | off | off (30 % also tried) |
| Temperature, flow | both raised | 230 °C, flow 102 % |
| Filament | dried | dry; damp gave milky micro-bubbles |

Why it works: light scatters at every gap between lines; slow, hot, slightly over-filled printing without fan closes the gaps. Measured side effects: parts swell beyond their size, tops are rough, overhangs and holes are poor, a small boat took about 5.5 h [M, S19]. Thick parts lose clarity; the result is frosted glass, not window glass [O, S22]. Bambu recommends a 0.8 mm nozzle for fewer line borders [D, S15]. A smooth plate gives a glassy bottom face; glue or texture prints into it.

### 4.5 Popular advice that measurements or makers do not support

| Advice often given | What was found |
|---|---|
| "Wipe the plate with alcohol before every print" | For textured PEI Bambu recommends dish soap and water and warns that alcohol may only spread the grease [D, S8] |
| "PLA never needs drying" | PLA is the least sensitive [M visual, S21], but Bambu recommends drying for parts that must look good or fit, and states that damp filament makes fits tighter [D, S3, S14] |
| "Glue stick makes prints stick" | On PEI, PLA needs none; for PETG on smooth PEI glue is there so the part lets go again [D, S2, S7, S33] |
| "More infill makes it strong" | Walls do more for the same weight [M, SUPPORT_FREE_PRINTING] |
| "Random seam hides the seam" | It leaves pimples all over [D, S11] |
| "Slower is always nicer" | Speed changes are what shows; and on CoreXY an outer wall near 120 mm/s shows the belt pattern most [D, S4, S5] |
| "The thinnest layer is the best quality" | At 0.08 mm and speed Bambu reports a fish-scale surface and recommends 0.12 to 0.16 mm [D, S4, 1 source] |
| "Clear prints need thick layers" | Both tested recipes use 0.10 to 0.12 mm with wide lines [D, S15; M, S19]; the forum rule "hotter, thicker, wider" is right on two of three [O] |
| "A 20 mm cube tells you the scale" | It tells the outside of a 20 mm cube. Holes and other sizes behave differently [D, S12, S13]; a respected tuning guide warns against tuning flow with calipers or changing steps per mm [D, S25] |
| "PLA shrinks 2 to 3 %" | Material tables give 0.3 to 0.5 % for PLA and 0.2 to 1.0 % for PETG [O, S35]; one user measured 0.5 mm over 100 mm in PETG on an A1 [M, 1 source, S35]. Bambu's profiles assume none [D, S1] |
| "Scarf seams are always better" | Bambu says "in most cases" [D, S11]; users report failures and strings [O, S36] |
| "Turn Z-hop off, it only costs time" | Opinion of one video (section 7). No measurement found either way; the lift protects thin, tall parts from a passing nozzle [O] |

## 5. The same result each time

### 5.1 Calibration: what is worth doing, and how often

| Calibration | Worth it? | When |
|---|---|---|
| Bed levelling before the print | Yes, always on [D, S7] | Every print |
| Flow dynamics (pressure in the nozzle), automatic on the A1 from firmware 01.04 [D, S16] | Yes | New brand or type of filament; after changing or wearing a nozzle; after changing temperature or flow limit [D, S16] |
| Flow rate | Only if tops show gaps or ridges after the above, and only after cleaning nozzle and extruder [D, S5]. Keep the default for Bambu filament | Once per other-brand filament type [D, S24, S25] |
| Flow limit and temperature tower | Other brands only; set the limit 10 to 20 % under the measured one [D, S24] | Once per filament type |
| Fit coupon (holes, pegs, first layer) | Yes, for anything that must fit [D, S13] | Per printer, nozzle and filament type; again when the brand changes |
| Vibration calibration | Automatic | After moving the printer |
| Retraction tuning | Rarely: defaults usually do [D, S24]; over 2 mm clogs [D, S5] | Only for a stringy other-brand filament, after drying |
| Steps per mm, scaling the machine | No [D, S25] | Never |

The order, where several are done: temperature, flow limit, flow dynamics, flow rate, retraction, and fits last [D, S24].

### 5.2 Drying and storage

Bambu's table [D, S3], shortened:

| Filament | Dry before use? | Oven with fan | Dryer in the filament box | On the heated bed of a closed printer |
|---|---|---|---|---|
| PLA Basic, Matte | recommended | 50 °C, 8 h | 45 to 55 °C, 12 h | 60 to 70 °C, 12 h |
| PLA Silk+ | recommended | 55 °C, 8 h | 45 to 55 °C, 12 h | 65 to 75 °C, 12 h |
| PETG | recommended; counted among the damp-loving kinds | 60 to 65 °C, 8 h | 65 °C, 8 to 12 h | 75 to 85 °C, 12 h |
| PCTG (filament makers) | yes | 60 to 75 °C, 4 to 6 h [D, S31] | | |

- PLA softens near its drying temperature: it must turn while drying, or it sticks together and deforms [D, S3].
- Dry when: the spool has been open for long or its history is unknown; it pops, strings or prints rough; the part must look good, fit or hold [D, S3].
- Store sealed with desiccant, also while printing [D, S3]. In a measured comparison a food dehydrator dried PLA and PETG about twice as well as vacuum, levelled off after about 12 h, and a sealed box with plenty of silica gel alone dried damp spools over days [M, S20].

### 5.3 Plate

- Wash with warm water, dish soap without oil or moisturiser, and a sponge or brush that reaches into the texture; rinse; dry. No acetone. Hold it by the edges [D, S8].
- How often: whenever a first layer shows a bare patch or after touching the face; as a habit, weekly or every ten prints [O].
- The plate named in the slicer must be the one on the printer [D, S6, S7].
- Smooth PEI with PETG or PCTG: glue as a release layer, and let the plate cool fully before removing the part [D, S7, S33].

### 5.4 Nozzle wear

- A worn nozzle behaves like a larger one: more strings, more plastic collecting on the nozzle, flow that seems too high [D, S5]. Flow dynamics must be calibrated again [D, S16].
- What wears: glow, carbon-fibre and other filled filaments; stainless nozzles wear quickly with them [D, S37]. Plain PLA and PETG wear a nozzle slowly. No maker's figure in hours was found; a forum figure of about 1000 h is one user's estimate [O, 1 source].
- Check by eye when a filament that used to print clean begins to string after drying. Keep one spare of each size.

### 5.5 Order on the plate and batches

- **Same part, same place, same company.** Layer time depends on everything on the plate, so one part alone prints differently from six [D, S4]. For a series, keep the plate the same.
- Fit-critical parts near the middle of the plate; the profiles name the best spot as the centre on the A1 and a third from the left on the X2D [D, S1].
- Tall thin parts not beside low wide ones when printing by layer: the nozzle travels over them all the time.
- Colour changes low on the part and few colours per plate [D, S10].
- One filament spool per batch where colour and fit must match; note the spool.

### 5.6 A short check before and after

Before: (1) the right plate, washed, named correctly in the slicer; (2) nozzle size fitted = nozzle size sliced; (3) filament: the right one, dry, enough on the spool; (4) first layer in the preview: nothing tiny or loose; (5) the room: no draught, nothing in the way of bed and head.

After: (1) bottom face: even, no bare patches; (2) corners flat; (3) one fit tried, or one size measured, on the first part of a batch; (4) strings or pops noted (dry next time); (5) one line in a print log: date, part, filament and spool, nozzle, profile, plate, what was wrong.

## 6. Exact size and fits

### 6.1 Where the error comes from

| Source | Size of it | Which way | Evidence |
|---|---|---|---|
| Shrinkage on cooling | PLA about 0.3 to 0.5 %, PETG 0.2 to 1.0 % | everything smaller; long parts most | O S35; one measured PETG value of 0.5 % on an A1 (1 source) |
| Round holes | 0.09 to 0.22 mm on the diameter in Bambu's correction model | smaller | D S1, S14 (our reading of the values) |
| Round outsides | up to 0.035 mm | either way | D S1 |
| First layer | 0.075 to 0.2 mm per side | wider; holes on the plate tighter | D S1, S26 |
| Flow slightly high, most on solid parts | not measured | outsides larger, holes smaller | O |
| Damp filament | not given as a number | fits tighter | D S14 |
| Settings as a whole | 70 mm length: 0.05 to 0.50 mm short; Ø15: 0.05 to 0.54 mm small, across nine settings on one printer | mostly smaller | M S28 |
| Small features | 3 to 8 % off on a few millimetres | varies | M S29 (weak: sizes in mm not given) |

Why holes are small: a slicer draws a circle as a polygon whose corners lie on the circle, so the flats cut inside it, and a line laid round a tight inner curve is pulled toward the centre. The long-known remedy is to draw the hole so that the flats touch the circle [O, S30].

### 6.2 What tolerance to count on

- **Absolute size, any settings:** between 0.05 and 0.55 mm off on sizes of 15 to 70 mm, mostly too small, measured on one desktop printer across nine settings [M, S28].
- **A tuned printer and one fixed profile:** about ±0.1 mm is the figure commonly given for well-set printers; no measured source for the A1 or X2D was found [O].
- **Repeatability** (the same part again with the same spool and plate) is better than absolute accuracy. This is what a coupon exploits. It was not found measured for these printers.
- **Bambu's round-hole correction** aims at fits "with standard parts such as bearings", for complete circles up to 50 mm lying flat, at a fixed 200 mm/s and full cooling, only for some Bambu filaments, tuned for default infill [D, S14]. Whether it applies to the A1, and to solid parts, is open.

### 6.3 Allowances to start from

Per side (half the difference of the diameters), for a 0.4 mm nozzle and PLA, to be replaced by coupon results:

| Fit | Start value | Source |
|---|---|---|
| Glued or pressed | 0.00 to 0.05 mm | O S32 (a university workshop guide, for Bambu printers) |
| Alignment peg that goes in by hand | 0.10 to 0.15 mm | O S32 |
| Easy sliding | 0.20 to 0.30 mm | O S32, S35 |
| Moving parts | 0.30 to 0.50 mm | O S35 |

Rules that go with them:

- A chamfer of 0.3 to 0.4 mm on every edge that starts on the plate and has to enter or receive something [O].
- Holes lying flat are rounder and truer than standing ones; standing holes need a teardrop or a flat top (SUPPORT_FREE_PRINTING).
- Tune in this order: dry filament, then flow and shrinkage, then first layer, then holes. Bambu advises steps of 0.02 mm for the last touch [D, S14].
- Shrinkage correction in Bambu Studio scales outsides only, not holes [D, S12]. The example numbers on Bambu's page (a 20 mm cube measuring 18.5 mm) are an illustration of the arithmetic, not a realistic shrinkage.
- A fit found in one filament is not valid in another [D, S13]. PLA Tough+ prints 25 °C hotter than PLA Basic and has its own flow on the X2D [D, S1].

## 7. The video "Crazy 3D Slicer Hacks for Perfect Prints!"

Factorian Designs, published 12 September 2024, 11 minutes [S34]. **Read, not seen:** its description, chapter list and complete automatic transcript were read in a browser on 2026-12-24. The pictures were not looked at, so nothing here judges how a surface looked. The slicer in the video is an older Bambu Studio; setting names are checked against 02.09.02.65.

**What it is.** One part, a thin hollow egg cup sold thousands of times, is stripped to a bare shell (no infill, one top and one bottom layer) and then given layers, infill and slow speed back only where they are needed, with modifier shapes. Claimed result: 30 % less time and 31 % less filament. Strength was shown by squeezing the part by hand, not measured.

| Tip | In Bambu Studio 02.09 | Support from elsewhere | Helps which product | Cost | For the Print page |
|---|---|---|---|---|---|
| Strip to a shell: infill 0 %, 1 top and bottom layer; switch off "Ensure vertical shell thickness" so no fill is added on slopes | Strength: sparse infill density, top and bottom shell layers; Strength, advanced: Ensure vertical shell thickness | The setting is documented [D, S18]; the saving is his own number (1 source) | Hollow figure parts, in principle. **Not cookie parts**: the standard asks for 100 % fill and three walls | Thin tops sag or show the infill; weak parts | Leave as a general choice. Figures already get their settings from the splitter |
| Avoid crossing walls, largest detour 200 | Quality, advanced: Avoid crossing wall; off in all profiles, detour 0 | Bambu names it against stringing [D, S5]; users report it does not always hold [O, S36] | Figures with many islands, PETG, multi-part plates | Longer travel | **Offer** for figures (proposal 9); known to the app as a setting of opened files |
| Concentric top, bottom and solid fill on round parts | Strength: top and bottom surface pattern | None found; a matter of looks | Round stamp backs and lids | None | Leave; cookie parts keep the standard's pattern |
| Z-hop off | Printer settings, extruder: Z hop when retract (0.4 mm, Auto Lift) | None found; opinion | None of ours: thin cutter walls and tiny parts are what the lift protects | Saves seconds | **Leave** |
| Even speeds: switch off "slow down for overhangs" and "slow printing down for better layer cooling", for even gloss | Speed: Slow down for overhangs; filament, cooling: Slow printing down for better layer cooling | The aim is confirmed: slow stretches are glossier [D, S4, S5]. Bambu's own way is different: lower the outer wall speed, or print more copies | Matte and Silk show parts | His way costs nothing but leaves short layers soft and overhangs rough; Bambu's way costs time | **Take the aim, not the way** (proposal 3). The page already warns "Tip may stay soft" where layers are short |
| More squish: change the Z offset in the printer's start code | Printer settings: machine start G-code | Bambu describes first-layer adjustment as an advanced step for uneven first layers only [D, S6] | None safely | A wrong value scrapes the plate or blocks the nozzle | **Leave.** The app passes start code on unchanged, by design |
| 0.1 mm more elephant-foot compensation, to hide the edge that the squish made | Quality: Elephant foot compensation | The setting is documented [D, S26]; the value is tied to his squish | Mating edges on the plate, if measured | Thin first-layer lines thin out; a brim may not join [D, S26] | Only from a coupon (proposal 5) |
| Change the first-layer line width a little so the bottom fill starts at the outside, not in the middle | Quality: line width, initial layer | None; depends on the slicer version | Round bottoms | None | Leave; the layer view shows where a fill starts |
| First layer at 30 mm/s | Speed: initial layer (50 on 0.4 mm; 16 on 0.2 mm already) | Common advice; no measurement found | Small and thin footprints | Seconds | Offer with the small-part help (proposal 7) |
| Settings by region with modifier shapes: more bottom layers here, a pillar of infill there, slow overhangs only there; the last modifier in the list wins | Right-click a part: Add modifier; per-modifier settings | Modifier parts are a documented part of the file format (BAMBU_COMPATIBILITY); the priority rule is his statement (1 source) | Split figures: strong around a peg, light elsewhere | Set-up work; he reports a bridging fault that moving the modifier cured | Already the idea of our height ranges; modifier shapes are proposal 5 of the Orca research. Keep it there |
| A pillar of infill instead of lightning infill; "lightning fails about 1 part in 30" | Strength: sparse infill pattern | His own count (1 source) | Hollow parts with an inner wall | A few grams | Leave |
| Top faces: three top layers only at the top, a slightly narrower top line, tune the top line width until no single dots remain, slower top speed | Quality: line width, top surface; Speed: top surface | Top layers and thickness are in every profile [D, S1]; the rest is his experience | Flat show tops of figures and lids | Seconds | Slower top surface could ride with "Fine"; the rest leave |
| Turn the part a little to line the seam up again | Seam: aligned; or paint the seam | Seam placement is documented [D, S11] | Round parts | None | Already there: seam by part |

**Is there value?** Some. The idea worth keeping is the method: look at the preview by line type and by speed, and spend layers, infill and slowness only where they do something. Charm does that for cookie parts with height ranges and could do it for figures. Three single tips are worth taking: even outer-wall speed for even gloss, avoid crossing walls for figures, a slow first layer for small footprints. The tips that change the printer's own code, Z-hop and the cooling slow-down trade reliability for seconds and suit a part that has been printed a thousand times, not a new one.

## 8. Where this touches the cookie cutter standard

Nothing here changes the standard; it changes only through its own rule. These are the points where a finding disagrees with it, or bears on it, said plainly:

1. **Bed temperature.** R23.5 section 4 lists "55 °C PLA bed" as a job value and says to confirm against the native presets. The installed A1 presets give **65 °C** for PLA on textured and smooth PEI; 55 °C is the X2D value [D, S1]. Now that all cookie parts are PLA Tough+ and cutters print on the A1, the listed value and the native preset differ.
2. **First layer and fits.** The stamp prints rear face down, so the mouth of the handle recess lies on the first layer, where elephant's foot narrows it. The A1's compensation is 0.075 mm [D, S1]. V7.1 tightened that recess by 0.10 mm. The standard sets "zero additional XY clearance" and gives no lead-in chamfer at that mouth as far as read. A coupon should show whether the mouth binds (test print 1); any chamfer or compensation is a decision for the standard.
3. **Clearances against what a printer holds.** Clearances of 0.05 to 0.15 mm (handle, V7.1) lie inside the spread found for home printers [M, S28] and inside the change between dry and damp filament [D, S14]. This agrees with the standard's own hold ("no fit has been tested in PLA Tough+") and argues for one coupon per filament rather than one for all.
4. **100 % fill.** The standard is firm on it. Two side effects are documented or likely: solid parts warp more [D, S6], and a small surplus of flow adds up to ridges and oversize [O]. No change proposed; the fit coupon should be printed solid like the parts.
5. **Ironing.** R23.5 section 5 irons at 60 mm/s and 0.16 mm spacing, against 30 mm/s and 0.15 mm prepared in the profiles [D, S1], and itself says the faster setting "still needs a finish test". Bambu adds two risks: the nozzle pushes on the part, and very low flow can clog [D, S17].
6. **Fine layers.** The handle recipe uses 0.08 mm layers with the High Quality process (outer wall 60 mm/s), which is on the safe side of Bambu's fish-scale warning for 0.08 mm at speed [D, S4]. The app's "Ultra fine detail" also reaches 0.08 mm on a 0.4 mm nozzle; which outer-wall speed it writes there should be checked against the same warning.
7. **Arachne, three walls, 0.2 mm nozzle for raised detail, 2 and 21 mm³/s flow limits:** all agree with what was found [D, S1, S27]. The 2 mm³/s holds for the X2D's direct nozzle; a 0.2 mm nozzle on its Bowden side is limited to 0.5 mm³/s [D, S1].
8. **The video's shell method** (no infill, one top layer) contradicts section 4 of R23.5 and is not proposed for cookie parts.

## 9. What stays uncertain

- No measured accuracy or repeatability figures for the A1 or X2D were found; the measured sources used other printers.
- The reading of Bambu's round-hole correction values (0.09 to 0.22 mm) rests on the names of the profile fields, not on the slicer's source code. Whether the correction is offered for the A1 is not known.
- Whether damp filament weakens parts: one visual test says no, a maker says yes; no strength measurement was found.
- Fan against layer strength for PLA: only one measured source, on PETG.
- Scarf seams, a lower flush multiplier and "avoid crossing walls": documented, but with mixed user reports and no measurements.
- Clear PCTG: the recipe is taken from PETG sources; PCTG datasheets give temperatures and drying only.
- Nozzle life in hours: no maker's figure.
- The meaning of "small perimeter threshold 0" was not confirmed in the slicer.
- Several Bambu wiki pages carry no date; they were read on 2026-12-24 and may change.

## 10. Sources

Read on 2026-12-24. "Search summary" means the page was not opened in full; its content came through a search result.

| | Source | Kind |
|---|---|---|
| S1 | System profiles installed with Bambu Studio 02.09.02.65 (profile set 02.09.00.89): filament, process and machine files for A1 and X2D, inheritance resolved | D, first hand |
| S2 | Bambu Lab wiki, [Filament guide: printer, nozzle, plate, glue](https://wiki.bambulab.com/en/general/filament-guide-material-table) | D |
| S3 | Bambu Lab wiki, [Filament drying recommendations](https://wiki.bambulab.com/en/filament-acc/filament/dry-filament) | D |
| S4 | Bambu Lab wiki, [Variation in print shine / gloss](https://wiki.bambulab.com/en/filament-acc/filament/print-quality/different-gloss) | D |
| S5 | Bambu Lab wiki, [Common print quality problems and solutions](https://wiki.bambulab.com/en/knowledge-sharing/common-print-quality-problem) | D |
| S6 | Bambu Lab wiki, [Model warping, falling off, or collapsing](https://wiki.bambulab.com/en/filament-acc/filament/print-quality/warping-falling-off-collapsing) | D |
| S7 | Bambu Lab wiki, [First layer not sticking](https://wiki.bambulab.com/en/knowledge-sharing/first-layer-not-sticking) | D |
| S8 | Bambu Lab wiki, [Textured PEI plate cleaning guide](https://wiki.bambulab.com/en/filament-acc/acc/pei-plate-clean-guide) | D |
| S9 | Bambu Lab wiki, [Print-by-object](https://wiki.bambulab.com/en/software/bambu-studio/sequent-print) | D |
| S10 | Bambu Lab wiki, [Reduce waste during filament change](https://wiki.bambulab.com/en/software/bambu-studio/reduce-wasting-during-filament-change) | D |
| S11 | Bambu Lab wiki, [Seam settings](https://wiki.bambulab.com/en/software/bambu-studio/Seam) | D |
| S12 | Bambu Lab wiki, [3D prints shrinkage](https://wiki.bambulab.com/en/knowledge-sharing/3d-prints-shrinkage) | D |
| S13 | Bambu Lab wiki, [XY hole / contour compensation](https://wiki.bambulab.com/en/software/bambu-studio/xy-hole-contour-compensation) | D |
| S14 | Bambu Lab wiki, [Auto circle holes-contour compensation](https://wiki.bambulab.com/en/software/bambu-studio/manual/auto-circle-contour-compensation) | D |
| S15 | Bambu Lab wiki, [Printing tips for translucent PLA/PETG](https://wiki.bambulab.com/en/knowledge-sharing/transparent-petg) | D |
| S16 | Bambu Lab wiki, [Flow dynamics calibration](https://wiki.bambulab.com/en/software/bambu-studio/calibration_pa) | D |
| S17 | Bambu Lab wiki, [Ironing](https://wiki.bambulab.com/en/software/bambu-studio/parameter/ironing) | D |
| S18 | Bambu Lab wiki, [Quality, advanced settings](https://wiki.bambulab.com/en/software/bambu-studio/parameter/quality-advance-settings) and [Strength, advanced settings](https://wiki.bambulab.com/en/software/bambu-studio/parameter/strength-advance-settings) | D, search summary |
| S19 | CNC Kitchen, [Transparent FDM 3D prints are clearly stronger](https://www.cnckitchen.com/blog/transparent-fdm-3d-prints-are-clearly-stronger), 10 Sep 2022 | M |
| S20 | CNC Kitchen, [Investigating different methods of filament drying](https://www.cnckitchen.com/blog/cyo43tzz88uqge65xgwz0wv8yvv3rs) | M, search summary |
| S21 | Hackaday on a test by Thomas Sanladerer, [Do you really need to dry filament?](https://hackaday.com/2021/11/29/do-you-really-need-to-dry-filament), 29 Nov 2021 | M (visual), second hand |
| S22 | Hackaday, [How to print PETG as transparently as possible](https://hackaday.com/2025/11/29/how-to-print-petg-as-transparently-as-possible), 29 Nov 2025 | O |
| S23 | Polymaker wiki, [Wet filament](https://wiki.polymaker.com/printing-tips/common-printing-issues/wet-filament) | D |
| S24 | OrcaSlicer wiki, [Calibration guide](https://www.orcaslicer.com/wiki/guides/calibration_guide) and [Tolerance calibration](https://www.orcaslicer.com/wiki/calibration/tolerance_calib) | D |
| S25 | Ellis' Print Tuning Guide, [Extrusion multiplier](https://ellis3dp.com/Print-Tuning-Guide/articles/extrusion_multiplier.html) | D |
| S26 | Prusa knowledge base, [Elephant foot compensation](https://help.prusa3d.com/article/elephant-foot-compensation_114487) | D |
| S27 | Prusa knowledge base, [Arachne perimeter generator](https://help.prusa3d.com/article/arachne-perimeter-generator_352769) | D, search summary |
| S28 | "Geometrical and Dimensional Deviations of FDM Additive-Manufactured Parts", [Metrology 4(3), 2024](https://www.mdpi.com/2673-8244/4/3/25): PLA, ABS, PETG on one desktop printer, nine settings, measured with a measuring arm | M |
| S29 | "Can the Dimensional Optimisation of 3D FDM-Manufactured Parts Be a Solution for a Correct Design?", [PMC11766861](https://pmc.ncbi.nlm.nih.gov/articles/PMC11766861/): ABS, PLA, HIPS, PETG | M, weak |
| S30 | On holes as polygons and "polyholes": [3D printing holes guide](https://all3dp.com/2/3d-printing-holes-screw-guide/) and an [OpenSCAD list thread](https://lists.openscad.org/empathy/thread/U5XIT6YYMQ53VY5CWK3GOSYZR6T7SINH?page=2) | O, search summary |
| S31 | PCTG data: [Fiberlogy](https://fiberlogy.com/en/fiberlogy-filaments/pctg/), [MatterHackers](https://www.matterhackers.com/store/l/matterhackers-pro-series-pctg-filament/sk/MTR4HXZN) and other makers' data sheets | D, search summary |
| S32 | A university workshop's [clearance and tolerance guide](https://wiki.cci.arts.ac.uk/books/digital-fabrication-lab/page/design-the-clearance-and-tolerance) | O, search summary |
| S33 | Prusa knowledge base, [Print surface preparation](https://help.prusa3d.com/article/print-surface-preparation_686951): PETG on PEI and glue as a separator | D, search summary |
| S34 | Factorian Designs, [Crazy 3D Slicer Hacks for Perfect Prints!](https://www.youtube.com/watch?v=dWL2swAqcyY), 12 Sep 2024: description, chapters and automatic transcript | O |
| S35 | Shrinkage and clearance figures in general guides: [shrinkage overview](https://www.3dsourced.com/guides/3d-print-shrinkage-pla-abs-petg/), [tolerances explained](https://www.snapmaker.com/blog/3d-printing-tolerances), and a user's [dimensional accuracy test on an A1](https://makerworld.com/en/models/1090467-dimensional-accuracy-test) | O, search summary |
| S36 | Bambu Lab forum threads: [avoid crossing walls](https://forum.bambulab.com/t/avoid-crossing-walls/251667), [scarf joints do not always work](https://forum.bambulab.com/t/scarf-joints-doesnt-seam-to-always-work/157900), [why does the sheen vary by layer](https://forum.bambulab.com/t/why-does-the-sheen-vary-by-layer/214441), [a nozzle's lifetime](https://forum.bambulab.com/t/whats-a-nozzles-optimal-lifetime/70603) | O |
| S37 | Bambu Lab wiki, [hardened extruder upgrade](https://wiki.bambulab.com/en/p1/manual/p1s-extruder-upgrade): stainless parts and abrasive filaments | D, search summary |

Charm Studio's own measurements cited above are in `docs/design/PRINT_WORKSPACE.md` and `docs/BAMBU_COMPATIBILITY.md`.
