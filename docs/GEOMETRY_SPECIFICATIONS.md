# Geometry Specifications

Canonical unit: **millimetres**. Angles are stored in **degrees** in documents and UI, converted to radians only inside kernel code.
All defaults below live in one central, versioned defaults module (`packages/defaults`) — never hard-code them in algorithms.

Status legend: **Spec** = required by REQUIREMENTS.md, **Interp** = our documented interpretation of an ambiguous requirement (parameter exposed so the user can change it).

## 1. Coordinate system and conventions

- Right-handed, **Z up**, build plate is the XY plane at Z = 0. Matches Bambu Studio / 3MF.
- Stamps are modelled in **print orientation**: backing on the plate, raised detail pointing +Z (debossing). Embossing stamps: face with engravings on the plate side is *up* (engraving from top face downward) — see §4.
- Cutters are modelled in print orientation: gripping lip on the plate, cutting edge at the top.
- Artwork is authored as seen on the **finished cookie**. A stamp's detail face is the mirror image; "stamp-facing orientation" (Spec 12.3) mirrors artwork about the Y axis automatically so the imprint reads correctly.

## 2. Imported design sizing (Spec 7)

| Parameter | Default | Notes |
|---|---|---|
| Longest dimension of nominal stamp footprint | 65.0 mm | Measured on the artwork's trimmed bounds (transparent margins ignored). |
| Aspect ratio | preserved | Non-uniform scaling only on explicit user action. |

**Interp:** "nominal stamp footprint" = the 2D bounding box of the backing outline when backing = Automatic contoured. If clearance, recess accommodation or minimum widths force the backing larger, the final size is reported (never silently changed) and the user can choose to shrink the artwork to keep 65 mm.

### 2.1 Thickening thin parts (Spec 8.3, as built 1.1.3)
1. **Centre line.** The thin parts (narrower than `minFeatureWidthMm`) are rasterised with a `thickenRasterMm` (0.025 mm) cell. An exact Euclidean distance and feature transform finds their medial axis: pixels where the nearest boundary point jumps across the stroke (by more than max(3 px, 1.6 × the distance to the edge), so boundary wiggles and blunt corners add no spurs). Every medial point gets a disk of diameter `minFeatureWidthMm + thickenCentreLineMarginMm` (1.05 mm). The union of the disks, traced from its distance field, is an even stroke with round ends. The raster only shapes added material: the drawing is kept exactly, because the result is always the drawing ∪ growth.
2. **Spacing.** Each detail's growth stays `minGapMm` from every other detail and from their growth. Spaces that growth makes narrower than `minGapMm` (searched 0.02 mm wider, so the coarser search arcs miss none) are filled when they lie inside one detail and are not most of a hole (wedges where lines meet), and otherwise lose the growth beside them. The drawing's own narrow spaces stay as drawn.
3. **Step growth** (`thickenStepMm` per step, as before 1.1.3) finishes whatever is still thin, then the spacing safety pass and the hole checks run as before. Single-point touches are separated by the smallest opening (≤ 0.002 mm) that removes them; the drawing is added back.

## 3. Debossing stamp (default mode, Spec 8)

| Parameter | Default |
|---|---|
| Backing thickness | 4.0 mm |
| Raised detail height | 3.0 mm |
| Overall height (no handle) | 7.0 mm (derived = backing + detail) |
| Raised detail draft | 5° per side since 1.1.4 (owner's decision 2026-12-10, so a 0.5 mm top is at least 1.0 mm at the wall foot; spec and 1.0–1.1.3: 3°), inward toward top. Embossing engraving walls stay 3° |
| Minimum raised detail width at top | 0.5 mm (overridable; 1.0 before 1.1.4, owner's decision 2026-12-10) |
| Root fillet | enabled, radius auto (user-overridable) |
| Handle socket | enabled, V3: 15.0 × 15.0 × 2.0 mm on the rear (plate-side) face, straight 0.7 mm then 40° chamfer to an 11.90 mm ceiling, Ø2.24 → Ø2.0 locating pin (§5.1) |

### 3.1 Taper math
For a draft angle θ per side and detail height h, each side of a feature moves inward by `h·tan θ` from base to top.

    base_width = top_width + 2·h·tan(θ)

Reference: top 1.0, h 3.0, θ 3° → `1 + 6·tan 3° = 1 + 6·0.0524078 = 1.31445 mm` (Spec says ≈ 1.314). This is a **regression test**.

With the 1.1.4 default 0.5 mm top: `0.5 + 6·tan 3° = 0.81445 mm` at the wall foot; with the 0.6 mm root fillet the foot reaches the backing about 1.95 mm wide where neighbours leave room. A 1.0 mm wall foot from a 0.5 mm top over 3 mm needs `atan(0.5/6) = 4.76°` per side; the 1.1.4 default 5° gives `0.5 + 6·tan 5° = 1.02496 mm` (regression test in `packages/contours/test/draft.test.ts`; FreeCAD measures the 1 mm validation strip's foot at 1 + 6·tan 5° = 1.52496).

Construction: the **top** contour is the authored (and thickened) artwork. The base contour is its outward offset by `h·tan θ` (round joins). The tapered solid is a ruled loft between offset levels (OCCT draft / loft, not visual scaling). This keeps the user's design at the top face — the face that touches the dough — dimensionally exact.

**Interp:** Spec 8.2 says the *top* keeps the minimum (1 mm in the spec, 0.5 mm default since 1.1.4), so taper is added outward at the base. Where outward base offsets of neighbouring features would collide, the base offset is locally limited and a validation warning is raised (never merge unrelated features silently).

### 3.2 Root fillet
- Concave fillet between detail side walls and the backing top face.
- Auto radius `r = min(0.6 mm, 0.4·local_gap, 0.5·local_feature_width)`, floored at 0 (fillet suppressed with a warning where no room). **Interp:** 0.6 mm cap is an initial engineering value for 0.2–0.4 mm nozzles; exposed.
- Fillets must not bridge the gap between two separate features.
- **As built (Phase 3):** the profile uses one radius (0.6 mm default). Where a detail lacks room for the full flare (draft travel plus fillet), its whole flare is scaled down so it stays at least the margin away from its neighbours (Voronoi bisection) and from itself (ray cast); the top face never changes. This is reported as "walls are steeper there". Base rings of different details that would still cross are redrafted with a larger margin. Since 1.1.3 the flare along each loop changes by at most 0.5 per mm of outline (`FLARE_SLOPE` in `draft.ts`), after the clamp and after every repair round, so a point that must lose its flare takes its neighbours down gradually instead of leaving a notch in the wall's foot.
- **As built (W-64, 2026-12-23), new raised stamps (`evenFoot` in the stamp's settings):** the outline of each level is the artwork together with a band of the allowed flare around its edge (`evenFoot.ts`), so the walls of an inside corner or a tight curve meet in one crease in place of being repaired point by point. The clamp keeps the margin to other details by half the distance to the nearest of them, and to the same detail by half the distance straight across free space; the sides of a notch down to about 28° do not count as such. The radius (0.6 mm), the draft and the margin are unchanged; the fillet is drawn in steps of about 18° (arc tolerance 0.008 mm, 0.02 mm before). Where the outlines cannot be nested the older way is used for that detail. Designs saved without the setting, and engraved stamps, keep the older way.
- **As built (W-64, 2026-12-23), new raised stamps (`roundFoot`):** where a point has less room than the full flare, its wall gets a profile of its own (`fitted` in `evenFoot.ts`) in place of the full one cut off: the draft stays and the radius shrinks to what fits, down to a quarter of the room (0.4 of it on a tight inside curve); with less room than that the wall is evenly steeper. A foot also takes at most 0.9 of the radius of an inside curve, so it does not fold there; real corners (more than 25° in one place) are no curves. Where there is room, draft, radius and margin are unchanged.

## 4. Embossing stamp (Spec 11)

| Parameter | Default |
|---|---|
| Backing thickness | 6.5 mm |
| Engraving depth | 3.0 mm |
| Engraving draft | 3° per side, narrowing toward the bottom of the engraving |
| Minimum detail width | 1.0 mm at the narrowest point |
| Bottom fillet | enabled |
| Handle socket | the V3 socket of §3 (2.0 mm deep), rear face |

Remaining material where front engraving overlaps rear recess: `6.5 − 3.0 − 2.0 = 1.5 mm` nominal with the V3 socket (1.0: `6.5 − 3.0 − 1.6 = 1.9 mm`; the spec's 1.9 mm assumed the 1.6 mm recess. The 6.5 mm backing was kept; open question to the owner, 2026-12-10). Validation measures the **actual** minimum thickness (including fillets) on the solid, not the nominal formula. Configurations below a configurable minimum (default 1.2 mm, **Interp**) are blocked with an explanation.

Orientation: **Interp:** embossing stamps print with the engraved face **up** (rear face with recess on the plate) so engravings need no support. The recess is then on the plate side; it is a 1.6 mm pocket, i.e. a bridged pocket opening downward — flagged for review in Phase 3 (alternative: print face down, recess up, engravings bridged). Final choice made with slicer evidence in Phase 3. **As built:** engraved face up, recess on the plate. The slicer comparison moves to Phase 7, when Bambu Studio loading and slicing are validated.

## 5. Handle (Spec 9.1)

Source of the 1.1 defaults: the owner's V3 design `Hello_World_V3_40deg_Corrected.3mf` (2026-12-10), measured by sectioning its meshes (mesh readings, ±0.01 mm).

| Parameter | Default (V3 fin) |
|---|---|
| Style | fin (flat grip); the 1.0 round knob stays available |
| Mounting base | 14.8 × 14.8 × 1.9 mm; straight 0.7 mm next to the fin, the remaining 1.2 mm chamfered at 40° to an 11.94 mm square mounting face |
| Pin hole | in the centre of the mounting face: Ø2.28 after a 0.25 mm 45° entrance chamfer, tapering to Ø2.08 at 2.15 mm deep |
| Fin | as deep as the base (14.8), 3.0 mm thick at the root and 4.5 at the top, 15.0 mm high, 1.2 mm root fillet, 0.5 mm top rounding |
| Print orientation | lying on its side (the fin profile on the plate); print height = base length 14.8 |
| Knob (1.0) | base 15.0 × 15.0 × 1.5, stem Ø10 × 10, 45° flare, grip Ø24 × 8, top rounding 3 |

### 5.1 Socket and fit (V3)
Socket: 15.0 × 15.0, depth 2.0; the walls rise straight 0.7 mm from the rear face, then lean in at 40° (measured from the rear face) by `1.3 / tan 40° = 1.549 mm` per side to an 11.90 mm ceiling. The pin is a 64-sided frustum from Ø2.24 at the ceiling to Ø2.0 flush with the rear face (64 sides: 0.0006 mm from the true circle).

Fit: the base is 0.1 mm smaller than the socket on every side on the straight part (14.8 vs 15.0) and the chamfers are parallel, so the horizontal gap stays ≥ 0.1 mm at every height (unit test); the base is 0.1 mm thinner than the socket (1.9 vs 2.0). The pin (Ø2.24 → 2.0) in the hole (Ø2.28 → 2.08) is a near-zero-clearance locating fit, as in the owner's design. The chamfer shortens the ceiling bridge from 15.0 to 11.9 mm and centres the handle.

Projects saved before 1.1 (schema ≤ 7) keep their vertical 15.5 × 15.5 × 1.6 recess and 15 × 15 × 1.5 knob handle exactly (migration to schema 8; regression test).

## 6. Handle recess placement (Spec 9.3)

Force-application estimate = area-weighted centroid of the **contact** region (raised detail top faces for debossing, flat face minus engravings for embossing), blended with the backing centroid. Search outward from that point (with rotation 0–90°) for the nearest pose where the recess square plus a minimum wall margin (default 2.0 mm, **Interp**) lies inside the backing and, for embossing, keeps the measured remaining thickness ≥ minimum. Treated as a geometric approximation, not a structural simulation.

The search first shrinks the backing by the square's inner radius (half its shorter side, plus margin): centres outside that region can never work, and an empty region ends the search at once. Centres inside the backing shrunk by the square's outer radius (half its diagonal) work at any angle without the exact test. Only the band between them runs the exact clipping test. (1.1: before this, a design with no room anywhere, such as thin script text, tested about 190,000 poses and could hit the 60 s kernel deadline.)

**Design-following backing (Spec 9.3, "expand or reinforce the backing"):** when the automatic backing has no room for the recess, a pad of recess + margin (grown by `backingDefaults.recessPadRoundMm` with round corners) is added at the search's start point and joined to the backing. Pockets closed off between the pad and the design are filled. The design is never moved or scaled. The stamp reports `backing-grown-for-recess`. Fixed backing shapes keep their own growth rule (§8.1).

## 7. Silhouette cutter (Spec 10)

| Parameter | Default | Status |
|---|---|---|
| Clearance from stamp | 1.0 mm per side | Spec |
| Total additional internal width | ≈ 2.0 mm (derived) | Spec/Interp |
| Overall height | 20.0 mm | Spec |
| Main wall thickness at base of blade taper | 3.0 mm | Spec |
| Cutting edge thickness | 1.0 mm | Spec |
| External gripping lip extension | 4.0 mm beyond main wall | Interp |
| Lower lip / transition height | 3.0 mm axial | Interp |
| Taper | exterior only | Spec |
| Internal wall | vertical | Spec |

### 7.1 Cross-section (perpendicular to the contour, inside on the left)

Let `C` = stamp backing outline. Inner wall contour `I = offset(C, +clearance)`.

    z ∈ [0, lip_h]          : solid from I to offset(I, wall_base + lip_ext)  (lip, 7.0 mm wide by default)
    transition              : smooth (fillet/chamfer) from lip top to main wall outer face, within lip_h  (Interp: 45° chamfer + fillet, exposed)
    z ∈ [lip_h, height]     : solid from I to offset(I, t(z)), t linear from wall_base (3.0) at z = lip_h to edge (1.0) at z = height

**As built:** `I = offset(C, clearance + 0.005)`: polygonal arcs sit inside the true arc by up to the arc tolerance, so the extra 0.005 mm keeps the clearance never below 1.0 (measured 1.005 per side in FreeCAD). The transition is a 1.5 mm flange plus a 1.5 mm fillet. In inside corners tighter than the taper travel the outer contour is a closing of the edge contour, so the blade top is locally thicker (reported, see REQUIREMENTS I-9).

The inner face is exactly `I` extruded vertically for the whole height. The taper never touches `I`. Offsets use Clipper2 (round joins, arc tolerance ≤ 0.005 mm) to handle concave regions and topology changes; tapered outer wall is built as a ruled surface between offset levels in OCCT.

## 8. Text (Spec 12)

| Parameter | Default |
|---|---|
| Font | Bút Lụa (licence verified and bundled, see FONT_LICENSES.md); DejaVu Sans bundled as well |
| Capital letter height | 10.0 mm physical, measured as the font's cap-height (OS/2 `sCapHeight`, fallback: measured height of "H") |

Scale factor `s = 10.0 / capHeight_units`. Descenders, diacritics and ascenders scale with the same factor (not normalised).

As built (Phase 4, `packages/typography`):
- Shaping: HarfBuzz (kerning on/off, GSUB/GPOS incl. mark positioning, so NFC and NFD Vietnamese give the same result). Glyph outlines are flattened at 0.005 mm (`textDefaults.flatteningMm`) and united with the non-zero rule; overlapping glyph parts and cursive joins become one region.
- Line height = (ascender − descender + line gap) × line spacing. Letter spacing (mm) is added between grapheme clusters, never inside one (marks stay on their letters). Alignment left/centre/right per line; vertically the block is placed by the first line's cap top and the last line's baseline (`middle` = centred on those).
- Bold = outward offset of the outlines (mm, round joins); a warning when it closes a counter. Slant = shear about the baseline, applied before any curve.
- Curves: the shaped line is bent continuously (not letter by letter, so cursive joins stay connected). The neutral line runs at half the cap height above the baseline, so letters keep their area within about 1 %. `radiusMm` is the baseline radius; an arc can instead be set by the angle the text spans (radius = width / angle). Circle = arc whose length wraps; ellipse = the baseline follows an ellipse with radii rx, ry. Text bent down sits under the curve. Overlap of the first and last letter on a full circle is reported.
- Minimum strokes: after layout the strokes are measured against `minStrokeMm` (default 0.5 mm since 1.1.4, was 1.0 = `contourDefaults.minFeatureWidthMm`) and `minGapMm` (0.6). Thin strokes are warned about with the capital height that would bring the thinnest stroke to the minimum (rounded up to 0.5 mm). Thickening (the Phase 2 algorithm, 0.1 mm steps for text) is opt-in, because on script faces it reaches the minimum only by filling letters in. The tip of a sharp corner on a thick stroke is not a thin stroke: a part that touches full-width material on one side only and ends less than `minStrokeMm` from it is not reported.
- The document stores both the text settings and the generated outlines; the kernel builds from the outlines, so a project builds identically without the font.

## 8.1 Stamp backing shapes (Spec 13)

| Shape | Outline (centred on the design's bounding-box centre) |
|---|---|
| Follows the design (default) | offset of the design by draft travel + edge clearance; separate parts joined by a closing so the backing is one piece (reported with the bridging distance) |
| Pill | rectangle with semicircular ends (radius = half the short side) |
| Rectangle / rounded rectangle | exact w × h; rounded corners `cornerRadiusMm` (4 mm default, clamped to half the short side) |
| Square | equal sides, the smallest that holds the design |
| Circle | exact: diameter = twice the distance from the centre to the design's farthest point |
| Ellipse | axes w × h (vertex count a multiple of 4, so the bounding box is exact) |
| Star | `starPoints` (5) points, inner radius ratio 0.55, tips and notches rounded by 1 mm (`minCornerRadiusMm`, at most a sixth of the short side), refit to w × h |
| Cloud / heart | parametric outlines (heart rounded like the star) refit to exactly w × h |
| Custom | an imported outline, scaled uniformly to fit |

Automatic size: the smallest size of the shape (keeping its proportions) that contains the design offset by draft travel + edge clearance, found by bisection to 0.01 mm; then grown in 3 % steps (up to 2×) until the handle recess fits with its margin. Manual size: exactly the user's w × h; when the design plus clearance does not fit, the stamp is not built and the error names the minimum size of that shape (both offered as one-click fixes). The design is never scaled, cut or moved to fit a backing.

## 9. Tolerances

| Item | Target |
|---|---|
| Critical linear dimensions in exported geometry | ±0.01 mm (Spec 18.2) |
| Export tessellation chordal deviation (STL/3MF) | ≤ 0.005 mm, angular 0.1 rad (`modelingDefaults.exportTessellation`). Mesh vertices lie on the true surface, so on convex curved faces the STL extents can sit up to 0.005 mm inside the exact B-rep bounds; still within the ±0.01 mm tolerance |
| Display tessellation | adaptive, independent of export; never used for measurement |
| 2D offset arc tolerance | ≤ 0.005 mm |

Digital model accuracy ≠ physical print accuracy. Physical tolerances are never claimed without real prints.

## 10. Phase 1 primitives (parametric)

All primitives are exact OCCT B-rep solids, created with their minimum-Z face on the workplane, centred in XY on their placement origin unless noted.

| Primitive | Parameters (defaults, mm / °) |
|---|---|
| Box | width 20, depth 20, height 20 |
| Rounded box | width 20, depth 20, height 20, radius 2 (≤ min/2) |
| Cylinder | radius 10, height 20, segments n/a (exact) |
| Tube | outer radius 10, wall 2, height 20 |
| Sphere | radius 10 (bottom touches workplane) |
| Cone | bottom radius 10, top radius 0, height 20 |
| Pyramid | base width 20, depth 20, height 20, sides 4 |
| Torus | major radius 10, minor radius 3 |
| Wedge | width 20, depth 20, height 20 |
| Polygon prism | sides 6, circumradius 10, height 20 |
| Teardrop (schema 25) | diameter 10, length 20 along X, point angle 45° from vertical (30–60°); the circle's bottom on the workplane, the point up: height r + r / sin(angle) |

Every primitive has an analytic volume and bounding box used as a geometry accuracy test.

**No-support fixes (W-62c, schema 25).** Rules in `modelingDefaults.overhang`: an overhang is a downward face more than 45° from vertical. *Overhang edges* (chamfer only) are the sharp edges where such a face meets another, all along the edge, in the part's printed orientation (its own and its groups' turn and mirroring), except edges within 0.01 mm of the part's lowest edge point (the plate) and smooth edges (faces meeting at under 1°). OCCT's chamfer adds a 45° gusset in an inside corner and cuts an outside edge; a flat underside wider than the chamfers stays an overhang. Where an outside edge of the set meets an inside corner of the set at a corner, the outside edge is left out (OCCT 7.x made an invalid solid there on a T of two boxes); every chamfered solid must pass OCCT's own check or the feature reports an error. A fillet refuses these edges (its foot is level). *Make it a teardrop hole* turns a round cylinder hole whose axis lies within 1° of level into a teardrop of the same diameter and length on the same axis and middle, point straight up; only the point is added to the hole. Neither is offered on cookie parts.

## Charm P1 geometry update (2026-12-12)

Schema 9 overrides the historical defaults below for new parts. Cutter offset uses the existing chord allowance and vertical bore. Outside draft interpolates radial thickness from 6 to 2 to 0.75 mm at Z 2.5, 4 and 15. Concave draft reductions raise a warning. Separate overlapping sloped rims are refused. The V3 pin uses 64-sided rings at the rear face, chamfer shoulder and recess floor. No R0.20 root fillet is used because the nominal socket leaves only 0.025 mm radial clearance. The grip hole is centered halfway up the fin along its print axis. Embossing depth is still manual and defaults to the legacy 3 mm. Check delicate motifs individually.
