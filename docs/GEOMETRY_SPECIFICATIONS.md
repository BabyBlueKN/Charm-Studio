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

## 3. Debossing stamp (default mode, Spec 8)

| Parameter | Default |
|---|---|
| Backing thickness | 4.0 mm |
| Raised detail height | 3.0 mm |
| Overall height (no handle) | 7.0 mm (derived = backing + detail) |
| Raised detail draft | 3° per side, inward toward top |
| Minimum raised detail width at top | 1.0 mm (overridable) |
| Root fillet | enabled, radius auto (user-overridable) |
| Handle recess | enabled, 15.5 × 15.5 × 1.6 mm, on the rear (plate-side) face |

### 3.1 Taper math
For a draft angle θ per side and detail height h, each side of a feature moves inward by `h·tan θ` from base to top.

    base_width = top_width + 2·h·tan(θ)

Reference: top 1.0, h 3.0, θ 3° → `1 + 6·tan 3° = 1 + 6·0.0524078 = 1.31445 mm` (Spec says ≈ 1.314). This is a **regression test**.

Construction: the **top** contour is the authored (and thickened) artwork. The base contour is its outward offset by `h·tan θ` (round joins). The tapered solid is a ruled loft between offset levels (OCCT draft / loft, not visual scaling). This keeps the user's design at the top face — the face that touches the dough — dimensionally exact.

**Interp:** Spec 8.2 says the *top* keeps the 1 mm minimum, so taper is added outward at the base. Where outward base offsets of neighbouring features would collide, the base offset is locally limited and a validation warning is raised (never merge unrelated features silently).

### 3.2 Root fillet
- Concave fillet between detail side walls and the backing top face.
- Auto radius `r = min(0.6 mm, 0.4·local_gap, 0.5·local_feature_width)`, floored at 0 (fillet suppressed with a warning where no room). **Interp:** 0.6 mm cap is an initial engineering value for 0.2–0.4 mm nozzles; exposed.
- Fillets must not bridge the gap between two separate features.
- **As built (Phase 3):** the profile uses one radius (0.6 mm default). Where a detail lacks room for the full flare (draft travel plus fillet), its whole flare is scaled down so it stays at least the margin away from its neighbours (Voronoi bisection) and from itself (ray cast); the top face never changes. This is reported as "walls are steeper there". Base rings of different details that would still cross are redrafted with a larger margin.

## 4. Embossing stamp (Spec 11)

| Parameter | Default |
|---|---|
| Backing thickness | 6.5 mm |
| Engraving depth | 3.0 mm |
| Engraving draft | 3° per side, narrowing toward the bottom of the engraving |
| Minimum detail width | 1.0 mm at the narrowest point |
| Bottom fillet | enabled |
| Handle recess | 15.5 × 15.5 × 1.6 mm, rear face |

Remaining material where front engraving overlaps rear recess: `6.5 − 3.0 − 1.6 = 1.9 mm` nominal. Validation measures the **actual** minimum thickness (including fillets) on the solid, not the nominal formula. Configurations below a configurable minimum (default 1.2 mm, **Interp**) are blocked with an explanation.

Orientation: **Interp:** embossing stamps print with the engraved face **up** (rear face with recess on the plate) so engravings need no support. The recess is then on the plate side; it is a 1.6 mm pocket, i.e. a bridged pocket opening downward — flagged for review in Phase 3 (alternative: print face down, recess up, engravings bridged). Final choice made with slicer evidence in Phase 3. **As built:** engraved face up, recess on the plate. The slicer comparison moves to Phase 7, when Bambu Studio loading and slicing are validated.

## 5. Handle (Spec 9.1)

| Parameter | Default |
|---|---|
| Mounting base | 15.0 × 15.0 × 1.5 mm square |
| Body | parametric, independently editable (no hard-coded body) |

Fit: recess 15.5 vs base 15.0 → 0.25 mm clearance per side; recess depth 1.6 vs base 1.5 → 0.1 mm proud of nothing (base sits 0.1 mm below the rear face). Both clearances derived and shown in the UI.

## 6. Handle recess placement (Spec 9.3)

Force-application estimate = area-weighted centroid of the **contact** region (raised detail top faces for debossing, flat face minus engravings for embossing), blended with the backing centroid. Search outward from that point (with rotation 0–90°) for the nearest pose where the recess square plus a minimum wall margin (default 2.0 mm, **Interp**) lies inside the backing and, for embossing, keeps the measured remaining thickness ≥ minimum. Treated as a geometric approximation, not a structural simulation.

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
- Minimum strokes: after layout the strokes are measured against `minStrokeMm` (default 1.0 mm = `contourDefaults.minFeatureWidthMm`) and `minGapMm` (0.6). Thin strokes are warned about with the capital height that would bring the thinnest stroke to the minimum (rounded up to 0.5 mm). Thickening (the Phase 2 algorithm, 0.1 mm steps for text) is opt-in, because on script faces it reaches the minimum only by filling letters in.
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

Every primitive has an analytic volume and bounding box used as a geometry accuracy test.
