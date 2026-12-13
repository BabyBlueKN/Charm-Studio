# Charm R24.0 — Multi-Level Relief & Fondant Transfer

**Status: owner-requested engineering design target; pending implementation, independent review and physical qualification.**
13 December 2026. Proposed revision identifier R24.0; integration lead must verify uniqueness before promotion.

This is a manufacturing amendment, not a separate software architecture or a claim of print readiness. It supplements [R23.5](../R23.5/STANDARD.md) and retains [P1](../R23.3-P1/Charm_R23_3_P1_Verified_Profile_Standard.md). The [active index](../CURRENT_STANDARD.md) remains authoritative until the implementation and regression evidence are delivered in the same PR under AGENTS.md. Explicit current job requirements take precedence. Preserve all compatible requirements, including sizing convention, mirror proof, approval, cutter, Handle V5.1, DuoLock, printer configuration and release holds. Do not retroactively alter saved geometry. The present approved baseline includes the 17 mm cutter, 0.50 mm blade, 0.35 mm per-side bore clearance, V5.1 bonded handle and flat-lip DuoLock parking through-holes. A later approved baseline supersedes these inherited references.

## 1. Default geometry and profile selection

For new multi-level artwork jobs, use the following design targets after activation. Retain a conventional single-height profile for simpler jobs and legacy geometry. These dimensions are **not physically qualified**.

| Parameter | Multi-level target |
|---|---|
| Closed backing | 4.00 mm nominal |
| Primary raised debossing | 4.00 mm above working backing plane |
| Short transfer perimeter | 2.00 mm above working backing plane |
| Secondary raised relief | Independently configurable |
| Recessed embossing | Independently configurable depth and floor |
| Maximum nominal stamp thickness with these defaults | 8.00 mm, excluding handle |
| Nominal stamping travel from tallest contact | 2.00–2.50 mm for the 4/2 configuration |
| General outline crown | 0.50 mm target |
| Fine lettering crown | 0.35–0.50 mm target, preserve variation |
| Raised artwork draft | Start at 5° per side, local exceptions as inherited |
| Minimum continuous backing | At least 1.50 mm beneath combined cuts |
| Infill and removable supports | 100% on every part and range; zero removable supports |

Use arbitrary valid feature heights, not a fixed two-height model. The 2 mm transfer perimeter is not a universal cavity depth or a guarantee of 2 mm finished decoration height. The 4 mm backing is a nominal starting point, not permission to violate the continuous backing limit when combining front cavities with rear mounting pockets. If a required cavity depth is incompatible, propose repositioning or an explicitly approved thickness or depth revision. Recalculate all dependent geometry and slicing. Preserve dimensions of legacy 3 mm raised relief jobs and explicit non-default parameters.

## 2. Artwork preparation and manufacturing treatments

Maintain a readable, editable artwork master from the supplied image, vector, shapes and text. Analyze the artwork at its **actual finished cookie size**, not in pixels. A photograph may be rectified and semantically interpreted, but uncertainty, occlusion, unknown scale and approximation must be disclosed. Do not substitute a generative redraw for verified dimensional geometry. Preserve identity, essential contours, type, counters, diacritics, directional landmarks and intended joins. Separate shadows, gradients, texture and extraneous objects from manufacturing features.

Assign every included feature a meaningful manufacturing treatment before approval:

| Treatment | Required geometry / intended impression |
|---|---|
| Primary debossing | Raised outline or motif, nominal 4 mm; main recessed impression |
| Secondary debossing | Raised outline or motif, arbitrary valid shorter height; shallower impression |
| Fondant transfer | Accessible hollow cavity bounded by shorter rim, nominal 2 mm; separately prefilled decoration |
| Recessed embossing | Cavity intended to form raised dough/fondant detail |
| Solid debossing | Filled raised region, not a transfer cavity |
| Outline-only | Raised stroke or hollow border without an intended colored prefill |
| Excluded | Retain editable source, omit from manufactured geometry |

Hollow geometry and a fondant-transfer manufacturing intent are separate concepts. Not every hollow outline is a transfer cavity. A filled raised region is not a prefill cavity. Do not classify solely by source color or generate every feature at one height. Support mixtures of these treatments in one stamp, including text, arbitrary shapes, imported SVG and image-derived regions. Keep source entities independently editable, without requiring rasterization or regeneration of unrelated artwork.

## 3. Fondant transfer geometry and release

Construct real, accessible fillable cavities. A standard raised rim surrounds a void down to the backing working plane; alternative floor elevations and recessed variants are allowed only if explicitly represented and checked. Store/report the actual perimeter height, crown width, cavity floor elevation, effective depth, opening dimensions, internal volume, draft, corner radii, nominal fill thickness/level, decorative color and intended travel. Distinguish decorative color from printer filament assignment. Preserve any intentional internal decorative features only when their geometry does not obstruct filling or release.

The prefill surface should nominally be flush with the shorter rim for the initial 4/2 configuration. Prefill colored fondant, remove excess, use an appropriate edible adhesive on the exposed transfer surface, then press to controlled contact and withdraw. Confirm all materials and adhesive suitability for the intended food-contact use independently. Do not promise transfer or advise use of unqualified hardware in contact with food.

Check that the cavity opens toward the dough-facing withdrawal direction and that internal walls have positive release draft; measure openings along the complete extraction path. For the normal raised rim, widening the solid toward the root reduces the interior opening at the floor, which should widen toward the rim crown. Do not apply the wrong taper sign to holes or assume exterior draft alone proves release. Avoid trapping undercuts, overhanging lips, inaccessible narrow channels, unsupported walls and sharp internal corners. Check actual internal volume after taper, fillets and internal features. Use separate filling or manual finishing when a combined cavity is impractical.

## 4. Nominal pressing-depth/contact proof

Use a coordinate system measured from the working backing plane toward the dough. Let H be the height of the first-contact raised crown, p be travel from that initial contact, f be a transfer cavity's exposed prefill elevation above the same plane (floor elevation + fill thickness), and t be initial main fondant thickness. For the undeformed planar model:

- Main surface at H - p; backing clearance H - p, assuming a flat backing plane.
- Nominal transfer contact travel p_contact = H - f. Positive p - p_contact is nominal overlap; negative is clearance. An overfilled cavity taller than the designated primary crown can become the first contact: detect and rebase or report premature contact.
- For each raised crown of elevation h, nominal penetration = max(0, h - (H - p)). Check against main fondant thickness t; warn or hold when the intended process penetrates through the sheet or reaches backing contact. Use actual local geometry when the planar assumptions fail.
- A fully recessed stamp has no positive raised first-contact height: define its reference plane separately instead of applying the 4/2 rule blindly.

For H=4, a cavity filled flush to f=2 contacts at p=2; at p=2.5 there is 0.5 mm nominal overlap. Underfill and overfill change this result. These are **geometric contact calculations only**; real flow, deformation, adhesion, transfer yield, release and final decoration height depend on material and testing. Show a cross-section at zero travel, first transfer contact and target travel, with measured gaps, fill levels, primary penetration and potential collisions. Do not promise a predicted real-world finished height.

## 5. Per-feature and local geometry control

Every feature, closed contour, open stroke, glyph occurrence and selected segment must have independently adjustable treatment, relief/depth, crown/stroke thickness, taper, offset, inclusion, rounding and relevant cavity properties. Support hollow/fill conversion and restoration of source geometry. Edits must modify actual manufacturing geometry, not just visual appearance. Use stable semantic identity and preserve unaffected geometry. Grouping and bulk treatment are permitted, but not at the expense of local overrides.

Crown width, root width, height and draft are coupled. Do not treat all four as freely independent contradictory inputs. Set a consistent set of driving dimensions, derive the others, and reject or ask for approval of conflicting constraints. Preserve local transition continuity, open counters and intentional joins. When modifying a shared treatment, do not inadvertently change unselected or locked entities.

## 6. Variable-height draft and shared walls

Start each raised feature wall (inside and outside) at the inherited 5° per side. For a straight stroke with height h and crown width w, root expansion per side = h tan(5°); root width = w + 2h tan(5°). Values below are nominal to three decimals, before local rounding.

| h (mm) | Expansion per side (mm) | Root width for 0.50 mm crown (mm) |
|---:|---:|---:|
| 1 | 0.087 | 0.675 |
| 2 | 0.175 | 0.850 |
| 3 | 0.262 | 1.025 |
| 4 | 0.350 | 1.200 |
| 5 | 0.437 | 1.375 |

Use actual normal offsets and height-dependent sections; do not stretch old 3 mm roots to 4 mm. Check clearances at all relevant levels of overlapping envelopes, including cavities, concavities and narrow features. Reduce draft only on affected segments by the minimum required amount under R23.5. Blend back to 5°; preserve positive draft and approved crown. Explicit nonstandard taper overrides require review and documented reasons. Verify actual normal sections and report reduced segments, angles, root and crown widths and minimum remaining gap.

Where a tall outline meets a shorter transfer rim, resolve the manufacturing intent before combining solids. Use a shared short wall, separated tall wall where clearance permits, controlled transition, omission of a redundant wall, or separate decorating operation. Prevent unintended double walls, thin slivers, inaccessible cavities and closed release paths. Check contact against actual prefill geometry; surrounding tall walls do not necessarily prevent contact, but may constrain deformation, obstruct filling or create unwanted impressions. Report and review real conflicts.

## 7. Manufacturing-aware simplification

Prioritize decorating practicality while preserving recognizable artwork. Remove photographic shadows, unnecessary gradients and insignificant decorative details. For transfer buttons, prefer hollow rims without internal crosses. Omit very small decorative buttons where unnecessary. Reduce or omit crowded stitching; preserve essential seams and character details. Evaluate narrow color regions, tiny highlights, wrinkles and texture for simplification or manual finishing.

Use physical dimensions, nozzle capability, stroke/gap widths, cavity access, aspect ratio, release, strength, cleaning and visual importance to justify recommendations. Reevaluate on rescaling. Maintain reversible exclusions and before/after proof; never silently discard essential features, change required dimensions or replace the source identity. The owner reviews substantial artistic changes. Offer exact, balanced and easy-decorating interpretations as appropriate.

## 8. Practical feature qualification matrix

Printing capability, ability to manually fill, and ability to reliably release are **three distinct limits**. No numeric minimum for fondant release is qualified by the values below. Generate compact calibration coupons sampling representative combinations, not a mandatory full factorial matrix.

| Parameter | Initial experimental candidates (mm) |
|---|---|
| Circular clear cavity openings | 1.5, 2, 2.5, 3, 4, 5 |
| Narrow clear channels | 0.75, 1, 1.5, 2 |
| Clear stitch spacing | 0.75, 1, 1.5, 2 |
| Transfer perimeter heights | 1.5, 2, 2.5 |
| Crown widths | 0.35, 0.40, 0.50, 0.60 |
| Internal corner radii | 0.10, 0.25, 0.50 |
| Primary heights | 3, 4 |

Measure clear opening at crown and floor after draft, not outer cavity diameter. Include circular buttons, oval eyes, bear-head, curved horn and larger transfer cavities, mixed-height shared boundaries, and sample floor elevations and under/overfill cases. Label coupon features. Check actual sliced paths. Avoid combinations that violate the approved geometry/strength rules. Record material and batch, nozzle, process, dimensions, fondant type and thickness, fill level, travel, adhesive conditions, repeated outcomes and failure modes. Determine tested printable, fillable and releaseable limits separately; do not extrapolate from a single coupon. Use the results as scoped, versioned evidence before setting universal numeric limits.

## 9. Precision lettering and composition

Use real authorized font outlines and proper shaping, kerning, tracking, multiline and curved layout where requested. For traced custom lettering, preserve source shape and disclose approximations. Support uniform contour offsets, target physical stroke width, adaptive thin-only reinforcement, preservation of natural thick/thin variation, individual glyph and segment adjustments, per-letter height/draft and spacing corrections. Respect compound glyphs and Vietnamese diacritics. Do not change only visual boldness or silently merge roots/counters. Measure actual crown/root widths and gaps; preserve the chosen font's identity.

Allow text, shapes and extra artwork to be combined within image, text or shape stamps. Retain source objects and local manufacturing settings. Revalidate after edits. For locked backing or cutter, check full fit without silently scaling existing artwork; propose repositioning, a new cutter/backing, or separate stamp when necessary.

## 10. Backing, cutter and mechanical compatibility

Inherit R23.5 or its later approved successor. For contour-following backing, derive the constant outward offset from the actual final raised roots, with adequate margin for included recessed-only features, fill internal voids and report sampled min/max margins. If an explicitly requested backing shape differs, document the approved exception. Preserve target cutter bore size and true normal clearance; do not apply clearance twice.

After any change in artwork, treatment, floor, height, backing or placement, recheck cutter passage, handle recess, receiver grooves, combined remaining backing, mechanical ligaments, parking through-holes, lever rotation, clip installation path, mounting compatibility, grip access and intended stamping travel. Do not scale hardware. For combined rear/front cuts, verify actual local remaining material, not only nominal backing thickness. Existing open mechanical qualification holds remain in force.

## 11. Decorating and release-risk assessment

Assess cavity access, extraction direction, minimum openings, narrow channels, high aspect ratios, sharp internal corners, undercuts, tight gaps, fragile artwork, possible fondant tearing, interference, excessive complexity, nominal travel and contact. Distinguish deterministic geometry findings from heuristic filling, release, cleaning and material behavior estimates. Identify affected entity and section; propose specific corrections (simplify, hollow, widen, round, reduce height, alter draft, space out or omit). Do not equate a printable path with a practical decoration.

## 12. Depth-control accessory — experimental only

Explore removable external spacers, adjustable travel stops, interchangeable 2.00/2.25/2.50 mm travel guides or a cutter-referenced stop. The numerical settings refer to travel from first contact, not absolute spacer thickness. Define the reference plane and main fondant thickness, account for tolerances, seating and compliance, and verify the stop on actual geometry. Avoid interference with cutting, grip, release or DuoLock. Test on samples before adoption. No required redesign of the existing handle, cutter or lock and no production default until separately approved.

## 13. Design proof, mirroring and approval

Before final manufacturing export, provide evidence derived from actual geometry:

- Readable source and reconstructed artwork, included/excluded/simplified detail comparison.
- Actual mirrored working face and simulated contact impression, retaining registration of all treatments, text and asymmetric landmarks.
- Relief-height map, color-coded fondant transfer map and cavity dimensions/volumes.
- Geometric pressing cross-section, nominal contact/overlap and release-risk map.
- Root/crown sections and localized draft exceptions, backing margin and stamp/bore/outer cutter dimensions.
- Actual rear hardware, assembled cutter and stamp, fit/clearance and locked/parked positions where applicable.
- A colored finished-cookie concept distinct from the geometric impression and optional manual finishing.

Preserve the inherited approval hold: stop for owner approval of actual design geometry before manufacturing export and final slicing; repeat after substantive changes. Mirror the entire artwork exactly once, including every transfer cavity and added text/shape. Repeat proof using reimported STL, transformed 3MF material parts and actual contact toolpaths at **each** critical height, not only the highest plane. Reject incorrect handedness, lost counters, alignment or missing paths.

## 14. Variable-height manufacturing and P1

Retain the current approved printer/material/nozzle assignments and separate native jobs (R23.5: X2D mixed-diameter stamps, A1 PETG cutters and handles, X2D MAIN precision hardware), orientation, 100% infill and zero removable supports. Use full native profiles; respect calibrated thermal, cooling and flow limits. Follow P1 in full, including installed-version provenance, round-trip comparison and actual slicing/mixed-nozzle validator; geometry-only fallback when these gates are unavailable or fail.

Do not blindly reuse historical Z7 relief ranges or the old cutter/handle recipes. Derive slicing boundaries from the actual geometry. Preserve the compatible current 4 mm backing recipe and its physical pocket/recess planes, bulk AUX widths, transition layers and exposed-face Z4 ironing only where applicable. For the usual 4/2 profile, resolve root attachment at Z4, short crown at Z6 and tall crown at Z8; include intermediate critical floor, rim and crown elevations. Recalculate all ranges for custom heights and floor elevations. Ensure exact final physical extrusion-bearing heights and fine finishing layers at each relevant crown. Avoid extra tool changes where feasible; verify actual material partition, bond interface and assignments. If recessed geometry or a changed backing conflicts with the usual AUX/MAIN boundary, review a valid revised process rather than assuming the usual material split works. Do not iron crown surfaces or bond paths unintentionally. Any cavity floor/wall finishing experiment must preserve dimensions and release and be tested before promotion.

Inspect support-free feasibility, layer schedules, bridges, path continuity, narrow strokes, actual widths, active temperatures, speed/volumetric constraints, tool mappings and checksums. Do not double-scale mixed-nozzle values or lower validator thresholds. Use actual sliced comparison for timing; do not promise a particular duration. Keep geometry and printer settings separate.

## 15. Decorating instructions

For every multi-level transfer job, deliver a region-labelled filling guide derived from approved geometry: colors, cavity volumes/levels, suggested prefill order, excess removal, proposed edible adhesive application regions, base fondant thickness, nominal travel, withdrawal sequence and manual accents. Distinguish tested settings from suggestions. Record where physical testing is needed; decorative colors must not alter print filament assignments. Never claim food-contact suitability from geometry or slicer success.

## 16. Physical qualification and release gates

Record PASS / FAIL / NOT RUN separately for artwork approval, exact geometry and exported dimensional checks, mechanical fit/collision calculation, native printer profiles, native round trip, slicing, mixed validator, printed fit/strength, practical filling, release, transfer adhesion, distortion, repeatability, cleaning and intended material suitability. Record representative repeated trials, observations and sample counts. Check printed walls for damage and wear. Do not invent results or equate computational fit with physical durability. The 4/2 geometry is a design target; the transfer process and DepthControl are unqualified until real tests. Do not send physical prints without explicit authorization. Hold affected production outputs when a required gate fails or is NOT RUN; provide labelled geometry and process targets only where native release cannot be validated.

## 17. Regression benchmarks

Use independently sourced actual artwork (do not hard-code examples into generic algorithms). If a reference image is absent, mark the benchmark blocked rather than substituting a different design.

| Benchmark | Required behavior |
|---|---|
| Teddy jumpsuit | Preserve main outline, seams, pocket/cuffs; 2 mm bear-face and two shoulder plus four larger side-button transfer rims; remove button crosses and tiny crotch buttons; omit chest-pocket stitching by default or space out approved alternative. Check bear facial details do not trap prefill. |
| Baby goat | Essential outline/hair/beard/mouth at primary height; horns, hooves, eyes and nose as 2 mm transfer regions; omit pink under-eye and inner-ear patches while preserving ear outlines; simplify texture/highlights if needed. Resolve shared walls. |
| Wattson | Fine script lettering, correct existing reference identity and local stroke adjustments; preserve the documented job-specific foot motifs and shared cutter compatibility where applicable. |
| PRECIOUS BOY | Fine lettering, curved artwork, negative-space and wheel gaps, correct impression types and mechanical integration at the documented job size. |
| Vietnamese text | Real shaping and diacritics, adaptive stroke engineering, per-glyph edits and counters. |
| Mixed composition | Image/text/shape entities together, add custom name/shape, independent treatments, edit without flattening, recheck locked cutter. |
| Transfer coupon | Actual 4/2 contact, altered heights, fill levels, accessibility and physical test evidence. |

For each available benchmark, measure exact geometry, verify mirrored contact and local feature parameters, report open checks, and test legacy projects without silently changing geometry.

## 18. Implementation and promotion

This proposal is the shared target for Codex and Claude. Follow [RELIEF_HANDOFF.md](../../../docs/RELIEF_HANDOFF.md) and the established parallel worktrees. Do not create a competing document or CAD engine. Extend the existing canonical relief contract rather than replace it; explicitly represent transfer intent and cavity/fill semantics separately from generic hollow geometry. Preserve stable identities, locks, revision checks, transactions and source geometry. Integrate geometry into the actual scene and export path before advertising the profile as usable. Both offline and AI-assisted workflows must use the same deterministic operations.

Codex owns manufacturing standards, schema/core geometry, typography geometry, press/contact calculations, mechanical validation, print/export and release integration. Claude owns artwork input/classification, feature editing UI, composition and visual maps, AI/MCP, decorating guides and browser tests, using the shared contracts. Coordinate shared files and review each other's work.

Before promotion: update central defaults, normal creation workflows, inspector, kernel and export as applicable; preserve old projects via versioned migrations; test real geometry (including mixed-height shared boundaries and explicit transfer semantics), normal new-project flow, locked-size behavior, editable composition, preview and native jobs where available. Update active index, agent references, universal manufacturing prompt, changelog, CHARM_TRACE and TEST_RESULTS in the implementation PR. Run typecheck, lint, unit, browser, build and independent validation; report actual results and outstanding gates. Keep unimplemented requirements pending. Promote R24.0 only when the program and required regression evidence agree; physical qualification must still be explicitly tracked and must not be inferred from software release. No unrelated changes or merge into main on the basis of this document alone.

## 19. Universal manual image-to-cookie-cutter execution

This manufacturing standard applies equally to manually requested generation by GPT/ChatGPT, Codex, Claude, another capable CAD agent, and Charm-Studio. It is not dependent on the application being installed or on a particular AI provider. [The universal generation entry point](../GENERATE_COOKIE_CUTTER.md) defines the common job procedure; the active index and linked dimensional standards define the numerical requirements. Maintain these in one shared source of truth.

The minimum normal user input is **one reference image or other artwork**. A requested size, modification, name, impression type or printer choice is an optional explicit override. Do not require the owner to repeat established geometry, handle, lock, material, orientation, infill, support, slicing or validation requirements for every design.

After this revision is activated, choose multi-level treatment automatically when the reference has practical contrasting decorations or mixed impression needs; use the conventional profile when a simple outline or single-height stamp is more appropriate. Do not force unnecessary transfer cavities or infer a specific decoration treatment solely from color. Make the choice and rationale visible in the first design proof. If the owner supplies no size, use the inherited 65 mm longest stamp footprint default (not 65 mm cutter bore), report the resulting bore separately, and preserve artwork aspect ratio. When a cutter dimension is explicitly supplied, use the inherited inside-bore convention. Automatically select compatible current-standard hardware and printer/material profiles unless explicitly overridden. Use the defaults in this amendment and inherited standards rather than asking the owner to specify routine measurements.

For multiple clearly separate designs in one image, propose individually named designs and state the intended count; do not merge their silhouettes unless the reference or instructions indicate a combined design. Resolve normal artistic and manufacturing decisions autonomously and disclose them at review. Ask only when the source is missing, target identity is genuinely ambiguous, a required dimension or semantic treatment cannot reasonably be inferred, a material engineering conflict exists, or a decision would significantly change the design. Consolidate unresolved choices into the mandatory actual-geometry approval checkpoint rather than repeatedly interrupting generation.

Once the owner approves the actual geometry, continue through export, independent checks, and native slicing as available without repeated approvals for routine settings. Do not skip the mandatory geometry approval or physical authorization/qualification gates. If a current standard, required reference file or compatible native manufacturing tool is unavailable, state the exact missing dependency, complete independent geometry and evidence where feasible, and label any outputs accurately. Never silently fall back to outdated remembered dimensions or claim unavailable execution capabilities.

## Proposal record

Baseline reviewed: integration/multilevel-studio at 6bc0f72773688169592b9d3ddc41424cce3a1b73; main at 23ba5c47abd9c03415cf3b13e93265c54fff1a5e. Existing schema 12 relief preview, draft persistence, optional cutter preview and physical-height printopt work are candidates, not a production release. Per the handoff, scene linkage, full transfer semantics, shared segment geometry, mechanical integration, native jobs and benchmark assets/evidence remain open. The candidate dimensions and accessory concepts in this amendment are not test results. No code, active index or physical qualification changed by this proposal.
