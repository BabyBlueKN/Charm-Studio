# Independent review: relief preview engine (Codex 637815f / 8343448 / 0baa92b)

Reviewer: Claude, 2026-12-13. Scope: `packages/kernel/src/occt/relief.ts`, `packages/kernel/test/relief.test.ts`, `packages/printopt/src/relief.ts`, `packages/document/src/relief.ts`, `packages/defaults` `reliefTargets`. Source review against R23.5 §1–2 plus the Codex unit tests run on this checkout. No independent section measurements, slicing or physical tests were run, so nothing here qualifies geometry for manufacture.

## Correct as reviewed
- **Mirror once.** `mapRegions(…, ([x,y]) => [-x,y], true)` reflects the readable master exactly once and reverses winding; no second reflection downstream (R23.5 §1 mirror rule).
- **Draft direction.** Raised and hollow walls widen toward the backing via `draftRegion`. Recessed pockets reuse the same frustum reflected about the backing plane, so the opening is widest at Z = backing and the floor narrowest: correct release direction. Reflection inverts wall winding, which is the right orientation for a cavity, and the floor keeps a +Z normal. OCCT `BRepCheck_Analyzer` passes in the coupon test.
- **Backing floor under cavities** is checked against `charm.minimumBackingMm` in both kernel and printopt.
- **Backing derivation** is a constant offset of the outermost roots with internal voids filled (`pads[0].outer`), as R23.5 §2 requires. A disconnected backing is refused, not silently bridged.
- **Exclusion** removes entities from solid, contacts and planning while keeping them in the draft.
- **Locked cutter** only checks clearance and never moves the bore; regeneration returns a new bore and mesh. Both are tested.
- **Hollow transfer cavity** is fillable: open to the top, floor at the backing face, rim = crown inset by `crownMm`, drafted on both walls. The cavity floor is the backing top (not a closed void); a rim closing or splitting the cavity is refused.

## Defects and gaps (proposed corrections)
| # | Severity | Finding | Proposal |
|---|---|---|---|
| R1 | **Blocking for benchmarks** | Overlap check uses each root's outer envelope only, so any feature inside another feature's counter (buttons and bear face inside the jumpsuit outline; goat eyes, nose and horns inside the head outline) is rejected as "nested". Both reference designs consist mostly of such features. | Test intersection against the root **material** (region with holes) plus `rootGapMm`, and cut nested roots out of the enclosing counter floor (the counter floor is already the backing top). |
| R2 | High | Any draft reduction (`clampedFraction` or `draftScale < 1`) fails the preview. R23.5 §2.3 allows minimal local reduction with reporting. Fine as a conservative first gate, but fine lettering (0.35–0.50 mm) will fail often. | Return per-segment reduction records (entity/segment ID, applied angle, min gap) as issues with `code: 'geometry'` and a location, so the UI can mark them; fail only beyond a threshold. |
| R3 | Medium | Penetration is the nominal plane intersection; recessed and hollow-cavity fill are reported as 0. Correct as stated, but the UI cannot show *how deep dough reaches into a transfer cavity*. | Add `cavityFillMm` per hollow/recessed entity = max(0, press − (tallest − rimHeight)) nominal, labelled geometric. |
| R4 | Medium | Raised `crownMm` is ignored (contract: solid crowns follow the outline). The assignment's "crown and stroke thickness controls" therefore must edit outlines (`offsetRegionEdge`), and the treatment field is misleading in the inspector for raised features. | Document it in `Treatment` JSDoc and validate `crownMm` only for hollow, or rename to `rimMm`. |
| R5 | Medium | `B = stampDefaults.debossing.backingThicknessMm` is read inside the algorithm; the draft carries no backing/stamp link, so the backing cannot follow a project's saved stamp. | Pass backing in `ReliefRequest` (default from defaults), pending the draft↔stamp link. |
| R6 | Low | Display mesh has no per-triangle geometry ID, so 3D picking and highlighting of a single entity are impossible. | Return `faceGeometry: Uint32Array` (triangle → index into `contacts`), built from the faces per entity. |
| R7 | Low | `pressMm` upper bound = tallest relief, i.e. travel ends at backing contact. If all features are recessed, `tallest` = 0 and only `pressMm = 0` is valid; the error message talks about crown contact. | Special-case the message for recessed-only designs. |
| R8 | Info | `reliefTargets.primaryMm = 4` / `transferMm = 2` are experimental (RELIEF_HANDOFF); R23.5 still says 3.00 mm relief. UI must label them experimental until the standard is revised. | Keep `standard` gating in the UI; no silent default change for saved projects. |

## Effect on the UI
- Segment- and outline-level treatment assignment is disabled in `selectionCommands` until mixed segment walls are built (kernel returns `unsupported`).
- Exclusion, whole-feature treatment and locking are enabled in the selection model; visible controls stay hidden until preview integration and UI review.
