# Charm Cookie Cutter Standard R23.5
**Master instructions for CAD, review and three-plate slicing**
12 December 2026 · Handle V5.1 · DuoLock flat lip and 3 mm ear · P1 printer checks

Use the latest explicit job instructions first, then this standard. Keep the P1 profile and validation requirements wherever compatible. The older R23.3 reference kit supplies source geometry and historical tests. Its mounting ears, pin, clip, lever bore, plate allocation and automatic export workflow are superseded. Do not reuse the old hardware STLs without the changes below. The current hardware is an engineering candidate pending physical qualification.

## 1. Review before export

1. Confirm design identity, dimensions, artwork meaning and printer targets from the request. Use mm. A requested cutter size means the longest inside dimension before baking. For a job without any size, retain the legacy 65 mm stamp footprint default and state it. Report the stamp and bore separately. The two jobs below use 70 mm bores.
2. Work from the supplied image or vector. Separate silhouette, strokes, solid regions, negative spaces and text. Trace smooth curves. Preserve identities, intended joins, counters and gaps. For typesetting, use real glyph outlines and shaping. For supplied lettering artwork, trace the actual contours and disclose smoothing or approximation. Never use a generative redraw as dimensional input.
3. Raised stamp artwork debosses the dough. Recessed cavities emboss it. Mirror the working face exactly once. Render the readable simulated impression, actual mirrored stamp, cutter and assembled rear hardware directly from the proposed geometry. Include dimensions, minimum and maximum margin, and close-ups for revised artwork or interfaces. For hollow feet, outline the soles and preserve individual toes. Preserve interior motifs when requested.
4. **Stop for design approval before generating manufacturing files.** Revise and show another preview for changed geometry. Once approved, export, validate and slice the agreed design. Never send a physical print automatically.

### Mandatory mirror verification for all stamps

**Text, numerals, punctuation, logos, footprints and every directional detail must appear mirrored on the physical working face.** After one contact transfer the cookie must match the approved readable design, including left/right placement. Apply this rule to raised and recessed details and maintain registration with the silhouette. Never mirror individual letters in place. Never rely on a preview-only reflection or mirror again in the slicer.

1. Keep one approved readable master. Record its upward direction and an asymmetric landmark. Account for the change between screen Y-down and CAD Y-up before applying a horizontal reflection. The net result must be one reflection, regardless of coordinate conventions.
2. Generate the face proof directly from the finished contact mesh. Look from the dough side toward the backing, with the design upright. Use only rotations to orient the view. Label the working face and show it beside a contact impression derived from that same mesh. For recessed regions include the cavity geometry. Do not substitute the original artwork for the simulated transfer.
3. Check a word and a landmark independently. On this onesie the stamp has the large B on the right and footprints on the left. The impression reads IT’S A Boy with the B on the left and feet on the right. Compare the transferred geometry against the approved master. Record mismatches and resolve them before approval.
4. After approval, repeat on the reimported STL, transformed 3MF parts and top contact toolpaths of the sliced job. Verify each stamp separately. Reject a readable working face, reversed cookie, mirrored part transform, missing counter or incorrect handedness. If a check is unavailable, mark it NOT RUN and hold the affected job.

## 2. Geometry and clearances

### Raised artwork • mandatory 5° draft

Use a 4.00 mm closed CAD backing with section 5 infill and 3.00 mm relief by default. Target 0.50 mm outline crowns and 0.35–0.50 mm for fine lettering. Preserve approved crown geometry and intentional stroke variation.

1. **Start every raised stamp feature at 5° per side from vertical.** Apply this to exterior and interior walls of outlines, letters, symbols, dots, stitching, filled motifs and isolated details. The solid widens toward the backing. This rule applies only to raised artwork. The straight cutter bore and mechanical interfaces retain their own specifications.
2. Construct the root from the crown by a normal offset of h × tan(5°) per side, where h is the actual relief height. At 3.00 mm the offset is 0.26247 mm. A straight 0.50 mm stroke yields a 1.025 mm root and a 0.52 mm stroke yields a 1.045 mm root, rounded to 0.001 mm.
3. **Reduce draft only where the full 5° would merge features, close an intended opening, cause a self-intersection or violate a documented clearance.** Check facing walls, counters and narrow concavities. Reduce only the affected wall segments by the smallest amount needed. Blend back to 5° as soon as clearance allows. Keep all unaffected walls at 5°. Never assign a lower angle by feature size, area, type or whole-design default.
4. For facing parallel walls, subtract the sum of their local root offsets from the crown gap to predict the root gap. Confirm with actual geometry throughout the relief. Preserve positive draft and the approved crown. If both cannot be maintained, show the conflict at review and obtain a design decision before export.
5. Verify wall angles on the generated geometry using sections normal to the contours. Check root and crown widths, clearances, open counters, connected regions and sliced paths. In the approval preview, mark every reduced segment with its location, reason, applied angle and minimum remaining gap. If no reductions are required, report that all raised walls use 5°. Recalculate the backing and cutter offsets after any root change and recheck hardware fit.

### Backing, cutter and handle

- Derive the backing from a **constant outward normal offset of the outermost relief root**. Follow straps, sleeves, cuffs and interior curves. Fill internal voids in the backing. Choose a uniform margin compatible with size and strength, then sample spacing around the whole boundary. Avoid arbitrary straightening for lock mounts. Reposition hardware instead. Report unavoidable exceptions at review.
- Construct a straight cutter bore by offsetting the finished backing outward 0.35 mm per side. Never scale the contour or add the same gap again in the slicer. Check the full axial passage and concave offsets. Hardware dimensions stay fixed.
- Cutter Z0 is the pressing face. Wall thickness is 2.00 mm through Z4. Overall cutter height is **17.00 mm** from the pressing face to the cutting plane. Taper the outside linearly over 13.00 mm from Z4 to a **0.50 mm cutting edge at Z17**. Keep the bore vertical. For 4 ≤ Z ≤ 17 mm the outward normal offset from the bore in mm is 2.00 − 1.50 × (Z − 4.00) / 13.00. Verify the complete top perimeter including concave transitions, plus the 1.25 mm wall at Z10.50 away from hardware. Confirm a continuous cutting path and final printed height during slicing. Qualify edge strength on a physical sample. The pressing lip extends 4.00 mm beyond the wall, with 2.50 mm outer thickness rising to 4.00 mm at the wall. Preserve wall and lip away from local ear machining.

### Handle V5.1 • permanent bonded mount, smooth shoulders

Use this geometry for new stamps. The owner adopted the V5.1 center hole on 12 December 2026. Preserve saved revisions. The recess, plate, socket, boss, grip envelope and print orientation remain compatible with V5.

**Centered through-hole.** Subtract one straight circular Ø4.00 mm bore through both broad grip faces, normal to them. Center it across the width and halfway up the 15.00 mm exposed grip, 7.50 mm above the shoulder plane or 9.40 mm from the mating face. Leave the edges square. Keep this bore separate from the blind mounting socket. Never scale it with the artwork. See the [face comparison](Handle_V5_1.png).

For the sideways Handle_V5.stl fixture, the bore axis is parallel to X. Center Y at the minimum Y plus 9.40 mm and Z halfway between the two Z bounds. The historical mesh and audit describe the blank only. Use an exact cylinder in CAD. Verify a clear Ø4.00 opening through the full grip thickness, an unchanged mount and a single closed body. Inspect the upper circular span in the sideways slice. Check sag, measured opening and strength on a printed sample before qualification. Do not silently substitute a teardrop or relocate the hole. The grip prints sideways on its flat edge with the teardrop point up. The stamp prints rear face down. Choose the square recess angle in CAD for each design. Dry-fit before permanent bonding. The square interface allows quarter turns at assembly. Check clearance from the receiver, lever sweep and backing perimeter at the chosen angle.

| Feature | Approved geometry in mm |
|---|---|
| Stamp recess | 15.00 square opening tapering at 45° per side to an 11.00 square floor, 2.00 deep in a 4.00 backing |
| Support boss | Centered solid Ø6.00 × 2.00 high from floor, flush with the stamp rear face |
| Plate | 14.70 square at shoulder, 10.90 square at mating face, 1.90 thick with 45° walls |
| Socket | Blind 2.20 deep from the mating face. Ø6.30 circular lower portion with two 45° tangent roof slopes meeting 4.455 above the centerline. No flat crown. |
| Grip | 16.90 overall, 15.00 above plate. Both shoulders curve continuously from 14.70 wide to 3.00 over 3.50 rise. Keep the approved upper grip and flat print edge. |
| Shoulder definition | Measure height from mating face. Mirror a cubic Bézier with (half-width, height) controls (7.35, 1.90), (4.75, 2.95), (1.50, 4.00), (1.50, 5.40). Use the supplied V5 mesh as the grip reference. |

- At the flush position allow 0.15 radial clearance on the circular arc, 0.15 lateral gap per tapered side measured horizontally, 0.10 under the plate for bonding and 0.30 at the boss tip. Hold the shoulder plane flush with the rear face during bonding. No built-in stops maintain the adhesive gap. Bottoming the plate reduces lateral clearance to 0.05 per side. Do not rely on friction.
- This design replaces the earlier small pin, cylindrical socket and stepped root. Neither old handles nor old recesses are compatible. Preserve the square taper on all four mating edges. Rotate the recess in the CAD model instead of changing the handle's printing orientation.
- Check the actual sideways slice at the teardrop roof and the stamp recess ceiling. The principal-axis gap at the recess floor is 2.50 per side, but other spans can be longer. Supports off does not guarantee zero bridging. Inspect the dry fit for sag, rocking, distortion, interference, adhesive clearance and full seating. Verify the actual PLA Basic backing and PETG handle, adhesive compatibility, cure and retention before use. A same-material test is preliminary.
- **Status:** geometry approved, physical qualification pending. The supplied test job is a separate A1 PETG trial for a handle and a 20 × 20 × 4 recess coupon. Its coupon represents the stamp rear interface only.

- Keep at least 1.50 mm continuous backing beneath combined cuts. Separate handle and rail pockets. Check clipping, root support, winding, positive volume, single bodies, manifold edges, degenerate faces, self-intersections and stray shells. Validate each material part and its union. The backing and relief meet at Z4 without volumetric overlap.

## 3. DuoLock hardware for each pair

Use two strong, widely separated mounting points per cutter. Each needs a lever, firm receiver, two longitudinal pin halves and one clip. Machine the following interfaces at full size.

| Part | R23.4 geometry in mm |
|---|---|
| Ear and pad | Ø10.60 ear, Ø5.20 through-hole, **3.00 axial bearing thickness**. Nominal radial wall 2.70. Blend into the reinforced rim with a Ø7 parking pad. Keep access under the clip. |
| Lever | Ø5.20 pivot bore, Ø7.80 hub, 5.00 arm width, 2.40 thickness, 7.00 finger extension. Dimple Ø3.80 × 1.50 at 9.80 pivot radius. |
| Split pin | Ø7.40 × 1.25 head, Ø5.00 × 6.60 shaft, Ø3.00 × 1.40 groove, Ø4.85 × 0.25 shoulder, then 0.65 taper to Ø3.65. Overall 10.15. Make two longitudinal halves forming a round shaft. |
| Retaining clip | Ø3.20 inside, Ø7.00 outside, 300° wrap, 60° opening, 1.90 radial section, 1.25 axial thickness. Round the ends locally by 0.10 where feasible. |
| Receiver | Firm full-width C-jaw, 11.10 transverse width, 2.40 roof, 2.20 connecting wall. Nominal 0.13 upper gap and 0.20 cam interference. |
| Edge slide | Groove mouth 2.70, head 3.80, depth 2.05 and length 7.70. Shoulder starts at 0.95 and ends at 1.20. Rail length 7.40, neck 2.60, head 3.70, depth 1.975 at 0.05 side fit. Keep lead-in. No rail detent, separate key or matching pocket. |

The groove moves 1.00 mm toward the head from R23.3. From the head outer face its axial extent is 7.85–9.25 mm. Pin-to-bore diametral clearance is 0.20 mm at both holes. Clip-to-groove diametral clearance is 0.20 mm. The clip has 0.15 mm total axial space inside the groove. Verify actual clearance to the ear separately. Preserve 1.95 mm backing under each isolated rail groove.

**Flat lip and parking through-holes, 12 December 2026.** Subtract a straight Ø4.15 mm cylinder normal to the pressing face through the complete local thickness of each Ø7 mm parking pad. Center it at the parked dimple location, 9.80 mm from its pivot at 90°. Keep the Ø5.20 pivot hole separate. Each cutter has two parking holes and two pivots. Preserve a flat lip with no track, floor, ramp or counterbore. The [face and section](DuoLock_through.png) supersede all blind-seat illustrations.

The Ø3.80 dimple retains 0.175 mm nominal radial clearance at full diameter. The nominal pad rim is 1.425 mm. Verify the as-modeled minimum within the 0.01 mm dimensional tolerance, open axial passage, continuous printed annulus, full pivot bearing, clip access and receiver engagement. The lever tip still rides up by a nominal 0.35 mm over the flat lip at fixed pivot position. Do not infer retention force from geometric overlap. Test wear, snagging, cracking and free release on a coupon.

Use 0° locked and 90° parked. Check insertion of the assembled shaft, removal path, ring access, jaw capture and handle clearance at both sites. Test full rotation at intervals no larger than 0.25°. Separate intended cam deflection from unintended collisions.

**Qualification hold.** The Ø3.20 clip cannot pass rigidly over the Ø4.85 shoulder. A seated CAD fit does not prove assembly. Do not force the clip. Evaluate an assembly sequence with the split halves on a coupon. The Ø3 groove has 43.75% less cross-sectional area than Ø4. Check bending, pin migration, clip cracking, whitening, pull-off, free swing, receiver friction, backlash and repeated cycling. Use 100 cycles and 10 N each way only as proposed screening tests, never as a load rating. Remove unqualified hardware before dough contact. Mechanical checks do not certify food-contact suitability or cleaning.

## 4. Three separate native jobs

Use complete native Bambu Studio projects or resolve the installed version’s machine, process and filament inheritance and include chains. Retain calibrated limits, thermal settings, cooling, pressure advance, retraction, startup, tool-change and end commands. Validate all variants, maps and overrides. Use Textured PEI, Arachne, 100% infill on all objects, parts and height ranges, 0.004 mm resolution, 0.010 mm gap closing, zero additional XY clearance and supports off. Use the native zig-zag token where appropriate. Verify spool, plate, nozzles and physical slots before printing.

| Plate | Contents and orientation | Printer, material and layers |
|---|---|---|
| 1 | Both stamps backing down. Group each base with its aligned raised details. | X2D mixed diameters. White Bambu PLA Basic GFA00 on AUX Bowden 0.4, yellow Bambu PLA Tough+ GFA10 on MAIN direct 0.2. Three walls, one change, prime tower off if validated. |
| 2 | Two cutters pressing rim down and blade up, two separate sideways handles. | A1 Combo 0.4, white Generic PETG GFG99. Three walls. Apply the section 4.1 cutter ranges. Use the separate section 4.1 sideways handle schedule. No ironing. |
| 3 | Four levers top face down, four receivers sideways, eight pin halves split face down and four flat clips. | X2D MAIN 0.2 only, yellow PLA Tough+ GFA10. 100% infill, five walls, 0.10 first, 0.08 subsequent. Outer 22 and inner 35 mm/s. No mixed-nozzle conversion. |

Scale counts to the actual order. Do not auto-orient. Current job values are 220°C Basic, 245°C Tough+, 55°C PLA bed, 255°C Generic PETG and 80°C PETG bed. Confirm against the actual native presets. Standard flow limits for this job are 21, 2 and 8 mm³/s respectively. Do not increase them to meet a time goal.

### 4.1 A1 cutter printing • 17 mm profile

Use the [cutter height ranges](Cutter_A1_ranges.xml) for new 17 mm cutters on Plate 2. This single-object example is a process override only. Start with the verified native A1 0.4 mm, 0.16mm Optimal and white Generic PETG profiles. Copy the ranges to each cutter using its actual one-based object order. Exclude handles. Do not apply the stamp mixed-nozzle conversion. Keep the native initial layer, bridge, small perimeter, cooling and flow restrictions. Preserve Arachne, three requested walls, zero extra clearance, no ironing and no supports.

**Print-time priority.** Compare total elapsed estimates for the same complete plate, including startup and cooling. Keep 100% rectilinear fill (native zig-zag) on cutters, handles, hardware, stamp backing and artwork. Remove sparse overrides and obsolete reinforcement modifiers. Never fill geometric holes. Preserve all mounting paths and cooling limits. Do not trade integrity, fit or detail for a shorter estimate.

On cutters, use 0.56 mm internal solid and sparse-infill line-width settings from Z0.50 to Z10.00 only. The latter setting controls fill paths even at 100%. Keep native perimeter widths and all final 5 mm precision settings. Use four bottom and six top layers with 1 mm minimum top thickness on the A1.

**Handle V5.1** • Use the [handle height ranges](Handle_A1_ranges.xml) on each sideways handle with three walls, outer 35 and inner 80 mm/s. Map the example ID to the actual one-based object order. Use Z0–0.20 at 0.20, Z0.20–0.50 at 0.15, Z0.50–14.50 at 0.25 and Z14.50–14.70 at 0.20 mm. This aligns the first 12 mm with the cutter. Keep native bridge settings. Inspect the teardrop socket and Ø4 bore roofs, plate taper and grip. Check dry fit and retention. If print quality fails, revalidate the fine 0.16 mm handle process on a separate plate with the correct final height.

| Physical Z span (mm) | Layer height (mm) | Layers | Outer wall and top surface (mm/s) | Inner wall and internal solid fill (mm/s) | Outer acceleration (mm/s²) |
|---|---:|---:|---:|---:|---:|
| 0–0.20 | 0.20 | 1 | 35 | 80 | 2500 |
| 0.20–0.50 | 0.15 | 2 | 35 | 60 | 2500 |
| 0.50–3.00 | 0.25 | 10 | 60 | 70 | 2500 |
| 3.00–12.00 | 0.25 | 36 | 65 | 72 | 2500 |
| 12.00–16.80 | 0.12 | 40 | 30 | 45 | 1000 |
| 16.80–17.00 | 0.10 | 2 | 22 | 30 | 1000 |

These are requested settings. Let flow and cooling slow actual motion. Keep the PETG ceiling at 8 mm³/s. The first three layers stabilize the pressing face. Confirm there is no roof across either parking hole. Check the 2.50 mm lip, 3.00 mm ear, 4.00 mm taper start and clip access. Keep the last 5 mm fine and slow even when more cutters increase layer time. Inspect the seam, wall-count transitions, single-line edge continuity, actual widths, gap fill, tool speeds and the last layer at Z17.00. Never force three paths into a 0.50 mm edge.

The cutter-only target is 91 layers. Recheck the effective schedule on the actual shared plate, including the sideways handle socket and grip hole. If the slicer synchronizes incompatible heights, separate cutters and handles into A1 subplates and compare combined times including startup. Preserve the handle recipe. For other heights recompute the final 5 mm and verify the transitions.

This recipe was sliced on coupons. Validate each approved job under P1 against the former 0.20 first then 0.16 mm baseline at 35/80 mm/s using identical placement. Check surface finish, edge strength, lip fit and lever motion on a physical sample. Record changes before release. No guaranteed time saving or physical qualification.

## 5. Ironed two-stamp recipe

Keep the entire 4 mm backing and all raised artwork at 100%. Three walls, three bottom layers, five top layers, minimum top thickness 0.80 mm. Request 55 mm/s first-layer fill and retain 25 mm/s first-layer walls. Keep bridges at 18 mm/s. Limit MAIN middle relief walls and fill to 58 mm/s for the physical Z4.16–6.44 span. Preserve finer attachment and final crown settings. Check actual volumetric demand against the 2 mm³/s limit and reduce speeds further when necessary. Use 0.56 mm widths for AUX inner walls, internal solid fill and sparse-infill paths through Z3.60. Preserve the outer wall, exposed transition and artwork widths from the source ranges. Do not carry the backing overrides onto MAIN.

Maintain the Z2.00 recess plane. Inspect rail shoulders, groove floor, bridge sag, adhesive fit and remaining backing. The final millimeter is solid, with four fine finishing layers and exposed-face ironing at Z4. Inspect physical extrusion-bearing heights separately from nonprinting layer-change events. Verify each artwork path and contact transfer after slicing.

| Physical Z span | Extrusion height | Tool and purpose |
|---|---|---|
| 0–1.20 | 0.24 including first layer | AUX rear face and groove shoulders |
| 1.20–1.46 | 0.26 | AUX backing |
| 1.46–2.00 | 0.27 | AUX recess floor boundary |
| 2.00–2.20 | 0.20 | AUX pocket closure |
| 2.20–3.60 | 0.28 | AUX solid backing |
| 3.60–4.00 | 0.10 | AUX transition. Iron exposed backing at Z4 only. |
| 4.00–4.16 | 0.08 | MAIN relief attachment |
| 4.16–6.44 | 0.12 | MAIN main relief |
| 6.44–7.00 | 0.08 | MAIN final detail |

Use top-surface ironing in the backing transition only, 10% flow, 0.16 mm spacing and 60 mm/s. Check that passes avoid the material bond and artwork crowns. The faster ironing setting still needs a finish test. Report actual heights, temperatures, widths, tool changes and any loss of detail. The current mixed utility uses surrogate values for MAIN. Its nominal range breakpoints and source heights can differ from physical Z. Recheck scaling with the installed utility before reuse. See [the source height ranges](Stamp_source_ranges.xml) for this two-stamp example.

## 6. Slicing and release

1. Use the installed third-party x2d_mixed_slice.py for Plate 1, with --filaments 0.4,0.2 --main 0.2 --aux 0.4 --plate 1 --first-layer 0.24. Preserve physical nozzle array [0.2, 0.4] and slot mapping [2, 1]. Index height ranges by one-based model order per the utility. Require a successful exit and width validator pass. Do not double-scale widths or reduce validator thresholds. Use native Bambu Studio for Plates 2 and 3. Set Plate 3 to slot 1 MAIN only with the actual installed AUX recorded.
2. Reopen saved jobs, check complete effective profiles and warnings, geometry transforms, indexed triangles, plate membership, bounds, model count, bed contact, narrow strokes, bridges and unsupported islands. Confirm wall paths, actual extrusion temperatures, Z schedule and material assignments in the toolpaths. Compare sliced checksums, filament, tool changes and time. Report PASS, FAIL or NOT RUN separately for profile audit, native round trip, slicing and physical tests.
3. For the known X2D saved-preset reset issue, first verify the actual printer, active nozzle mapping, slice-info and G-code. If the correct diameter array differs from the underlying preset and the override is missing, add nozzle_diameter once to the last printer group of different_settings_to_system in Metadata/project_settings.config. Use X2D_Validate_and_Retain_Nozzles.py for the mixed job. For a single-tool X2D job, check its own mapping independently. Never relabel a nozzle, edit toolpaths to disguise a mismatch or apply this repair to the A1. Compare all other entries byte-for-byte and verify the embedded MD5. Use the suffix _PresetOverride.gcode.3mf for repaired jobs.
4. Deliver one pre-sliced .gcode.3mf per plate with printer presets, estimated time and material use. Keep editable CAD and audit records separately. If settings or slicing cannot be validated, label the affected output and provide geometry for review only. Keep prior files versioned. Never substitute an earlier design or an unverified profile. Do not bypass machine checks. Confirm nozzle and spool mapping in the live send dialog.

## 7. Historical R23.4 reference run • 70 mm pair

The archived Plate 2 and handle meshes use the earlier 14.80 mm plate. For V5.1, rebuild both the stamp recesses and handles. Re-slice Plates 1 and 2 after checking the assembly. The separate DuoLock hardware is unchanged.

**Withdrawn for the onesie.** The historical onesie working face had readable lettering. Do not print the old stamp plate or reuse its preview or mirroring code. The corrected design requires new approval and slicing.

These models, scripts, sliced jobs and times predate R23.4.1. Their main artwork walls used approximately 3.72° for the teddy and 3.05° for the onesie. Their area-based offset logic is superseded. For any new build, apply section 2 and repeat geometry review, validation and slicing before release.

The teddy jumpsuit follows the relief with a measured 1.564–1.566 mm border and a 70 × 45.99 mm bore. The 70 × 67.68 mm onesie uses the supplied IT’S A Boy artwork, outlined soles, ten separate toes, two small heart outlines and the larger hollow heart. The handle is shifted 6 mm toward the neckline. These are job-specific choices. Both use 69.30 mm stamp height.

| Plate | Bambu Studio estimate including startup | Filament |
|---|---:|---:|
| 1 • Ironed stamps | 1 h 59 m 34 s | 23.45 g Basic + 2.95 g Tough+ |
| 2 • Cutters and handles | 2 h 01 m 49 s | 25.65 g PETG |
| 3 • Four lock sets | 2 h 14 m 35 s | 4.58 g Tough+ |

Bambu Studio 02.09.01.70. Archive integrity, embedded G-code MD5, plate counts, material IDs, nozzle mapping and slicing passed. Plate 1 used one nozzle change with final Z7.00. Historical Plate 2 ended at Z14.92 for its superseded 15 mm cutter. Do not use that layer height as the current endpoint. The nominal lock fit is computational only. Live printer mapping, a full GUI round-trip comparison, physical print quality and fit qualification remain unverified.
