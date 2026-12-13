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
| R2b | **Blocking for traced artwork** | Reproduced in the browser (apps/web/e2e/relief.spec.ts, frame scene). A traced frame with a square counter fails with "Draft conflicts with the approved outline", but `clampedFraction = 0` and `draftScale = 0.914`. Marching squares leaves about 0.17 mm 45° chamfers at the counter corners. When the counter shrinks by the 0.35 mm root offset (4 mm at 5°), those short edges collapse, and the per-vertex cap (`p.sMax < sMax`) counts that as reduced draft. Nothing merges and no opening closes, so R23.5 §2.3 does not call for any reduction. The preview gate `d.draftScale < 1` therefore rejects ordinary traced outlines. | Distinguish edge collapse inside a single offset (allowed: the root is the exact normal offset) from a clearance or merge clamp. Gate on `clampedFraction` and real gap violations, or report per-vertex caps with location instead of failing. |
| R3 | Medium | Penetration is the nominal plane intersection; recessed and hollow-cavity fill are reported as 0. Correct as stated, but the UI cannot show *how deep dough reaches into a transfer cavity*. | Add `cavityFillMm` per hollow/recessed entity = max(0, press − (tallest − rimHeight)) nominal, labelled geometric. |
| R4 | Medium | Raised `crownMm` is ignored (contract: solid crowns follow the outline). The assignment's "crown and stroke thickness controls" therefore must edit outlines (`offsetRegionEdge`), and the treatment field is misleading in the inspector for raised features. | Document it in `Treatment` JSDoc and validate `crownMm` only for hollow, or rename to `rimMm`. |
| R5 | Medium | `B = stampDefaults.debossing.backingThicknessMm` is read inside the algorithm; the draft carries no backing/stamp link, so the backing cannot follow a project's saved stamp. | Pass backing in `ReliefRequest` (default from defaults), pending the draft↔stamp link. |
| R6 | Low | Display mesh has no per-triangle geometry ID, so 3D picking and highlighting of a single entity are impossible. | Return `faceGeometry: Uint32Array` (triangle → index into `contacts`), built from the faces per entity. |
| R7 | Low | `pressMm` upper bound = tallest relief, i.e. travel ends at backing contact. If all features are recessed, `tallest` = 0 and only `pressMm = 0` is valid; the error message talks about crown contact. | Special-case the message for recessed-only designs. |
| R8 | Info | `reliefTargets.primaryMm = 4` / `transferMm = 2` are experimental (RELIEF_HANDOFF); R23.5 still says 3.00 mm relief. UI must label them experimental until the standard is revised. | Keep `standard` gating in the UI; no silent default change for saved projects. |

## Follow-up review of Codex cb7d7c0 (schema 14) on the owner benchmarks — 2026-12-13
Evidence: `apps/web/e2e/benchmarks.spec.ts` on bundled Chromium (port 5174) drives both owner pictures through the editor's generic controls and records the kernel verdict. The drafts were dumped with `BENCH_DUMP` and analysed in Node against the shared `draftRegion` and `offset`. No slicing or physical test was run.

- **R1, R6: resolved as far as the benchmarks reach.** Features inside counters no longer fail as nested, and `faceGeometry` is present.
- **R2b: resolved only for convex counters.** `convexCounter` rescues a region only when every counter is convex and the exterior has `draftScale === 1`. Traced line art rarely meets that.

| # | Severity | Finding | Proposal |
|---|---|---|---|
| R2c | **Blocking for both benchmarks** | `draftScale < 1` still rejects almost every traced feature: 21 of 22 included features in the two drafts. That includes simple blobs such as the jumpsuit buttons (draftScale 0.90–0.95) and the goat eyes (0.87–0.94). The cause is per-vertex caps where a short edge between concave corners collapses (`loopPoints` sStar), plus the repair halving. Measured against the exact normal offset of each crown (`offset(region, s)`), the root's mean deviation is 0.0004–0.03 mm, against flares of 0.175 mm (2 mm hollow) and 0.35 mm (4 mm raised). Larger local deviations (up to 0.75–1.09 mm) occur only where a narrow slot or notch would close, which is exactly where R23.5 §2.3 permits minimal local reduction. **Experiment, not committed:** with only that gate removed (keeping `validateRegions`), the reinforced jumpsuit builds a valid solid of 10,809 mm³ at default travel. | Implement R2 as R23.5 §2.3 and §2.4 describe. Keep full draft wherever the exact offset allows. Reduce only the affected segments, and report each reduction (entity, location, applied angle, remaining gap) as a review issue instead of failing. Fail only for non-positive draft, a lost crown or invalid regions. Measuring the root against `offset(region, s)` would separate real reductions from vertex-collapse artefacts. |
| R9 | **Blocking for the goat** | Transfer regions drawn directly against their outline (hooves, horns) overlap or touch the primary outline's crown (overlap > 1e-4 mm², or a 0.003 mm gap, where 0.575 mm is needed). Every root must keep `rootGapMm` from every other root, and the transfer volume is fully reserved, so the outline cannot also serve as the cavity rim. Without the draft gate, the goat is rejected with "Root clearance or transfer volume conflict". | Decide the shared-wall semantics (R24.0 proposed): either the adjacent primary wall becomes the cavity rim (shared wall), or the user explicitly insets the cavity, which the UI would offer as a reviewed command. Until then the editor cannot produce a buildable goat without changing the drawn artwork. |
| R10 | Info | At the default 65 mm size, the jumpsuit's drawn outlines are 0.08–0.46 mm wide everywhere, below the 0.5 mm minimum crown. The goat's are 0.83 mm or wider. | Handled in the editor: Too thin selects them, and Reinforce widens thin parts only with the shared `thicken` (four outlines in 4.3 s, in the imaging worker), keeping 0.6 mm gaps. No engine change needed. |

## Second follow-up: Codex 558d01c (concave-edge sweep, conflict corners) — 2026-12-13
Evidence: the benchmark spec records the verdict and the number of marked conflict corners (`[data-testid=draft-conflicts]`), on bundled Chromium.

- **R2c: partly resolved.** Short concave edges are swept at full draft, the 3-disc and frame scenes build, and conflicts are now located. Both benchmarks are still rejected with "Draft conflicts with the approved outline":
  - Jumpsuit: 2,497 marked corners (reinforced outlines, bear face and buttons filled).
  - Goat: 83 marked corners, all at the chest-fur strokes below the mouth; the eyes are no longer marked.
- **Not caused by Reinforce spacing.** With Reinforce keeping the shared 0.6 mm gap the jumpsuit had 2,413 marked corners; with the relief root clearance (0.75 mm for a 4 mm crown at 5°) it has 2,497. Reinforce now keeps the larger gap, which R23.5 §2.4 requires anyway.
- **Larger sizes do not clear the goat.** At 90 mm the goat is still rejected with the same message. (The benchmark tests' own thresholds are tuned for 65 mm, so this was a one-off check, not a committed test.)
- The proposal under R2c stands: report minimal local reductions as review issues instead of rejecting the design. A whole traced line-art outline with thousands of marked corners is not something a user can fix corner by corner.

## Third follow-up: why the sweep fails, and an editor-side clean-up — 2026-12-13
Evidence: the drafts dumped from the benchmark spec were replayed in Node through an instrumented copy of `sweepRing` (scratch only, never committed). Then the unmodified `reliefPreview` ran in the browser (bundled Chromium, port 5174). Codex's code was not changed. No slicing or physical test was run.

**Where the unmodified sweep gives up**
- **Jumpsuit:** only one feature fails, the garment outline. Its outer ring (1,332 points) hits a reversal spike. Two counters split at 0.003–0.004 mm. Two more counters hit spikes. One counter has 1,607 points, above the 1,500-point cap.
- **Goat:** five features fail, from spikes, the budget, and splits at 0.025–0.107 mm.
- Every one of these is a tracing artefact (a hair or notch under 0.1 mm), or a slit narrower than two drafted walls plus the root gap (0.75 mm at 4 mm and 5°). Such a slit cannot keep the R23.5 §2.4 root gap at any draft.

| # | Severity | Finding | Proposal |
|---|---|---|---|
| R11 | Medium | The `sweepRing` budget is a fixed 16,000,000 minus n² per event, so a ring of about 1,000 points gives up after about 16 events. The 1,500-point cap rejects traced outlines that are otherwise fine. | Scale the budget with n (for example k·n²·log n), or process events with a priority queue, so the cost is not n² per event. |
| R12 | Medium | Notches sharper than about 60° are rejected at once as "reversal spikes" (miter speed > 2 when expanding, > 100 when projecting). | Treat a spike as a local draft reduction (R23.5 §2.3) and report it, rather than rejecting the whole feature. |
| R13 | Medium | A split event (a slit closing during the sweep) returns null, and the user sees the generic "Draft conflicts with the approved outline" with thousands of markers. | Report "slit narrower than X mm at (x, y) cannot keep the root gap", with one marker per slit. Or apply a local reduction and report it. |

**Editor-side resolution (Claude-owned, reviewed by the user, not silent):** the new **Clean outlines** command (`prepareOutlines` in `apps/web/src/editor/artworkTree.ts`) runs on whole, unlocked, selected features. It uses the shared contours operations only:
- an opening and closing at 0.05 mm, which removes specks, hairs and pinholes under 0.1 mm;
- a closing at half of `reliefClearanceMm` (0.75 mm for the current targets), which closes slits that cannot keep the root gap;
- simplification at 0.02 mm.

Gaps between separate features are not touched. A feature that comes apart keeps its ID on the largest piece, and each extra piece gets a new ID with the same treatment and source. The toast reports the area changed and the point counts. One Undo restores the traced outlines.

**Result with the unmodified kernel (benchmark spec, two runs, same result):**
- **Jumpsuit:** 6.93 mm² changed across the included features. The verdict is **"Relief solid valid · volume 10944 mm³"**. Before the clean-up there were 2,497 marked conflict corners. Visible effect: slits where the strap and pocket lines meet the body are filled.
- **Goat:** 14.02 mm² changed. All draft conflicts are gone. It is now rejected only with "Root clearance or transfer volume conflict", from the hooves and horns drawn against the outline. That is R9, and still needs Codex's shared-wall decision.

This does not replace R11–R13. The clean-up changes the drawn artwork slightly and needs the user's review. The engine should still reduce draft locally, and report it, wherever a user keeps a narrow slit on purpose.

## Fourth follow-up: text and shapes through the unmodified kernel — 2026-12-13
Evidence: scratch probes, never committed, ran `reliefPreview` (4 mm raised, 5°, unmodified) on text and shapes alone. The composed jumpsuit ran in the benchmark spec on bundled Chromium. No slicing or physical test was run.

| Input | 5 mm | 7 mm | 10 mm |
|---|---|---|---|
| DejaVu Sans H, N, e | valid | valid | valid |
| DejaVu Sans é | root clearance (the accent is about 0.1 mm from the e at 5 mm) | root clearance | valid |
| DejaVu Sans "Bé Na" (text alone) | root clearance | root clearance | "Disconnected backing" (text alone has no silhouette) |
| Bút Lụa (default script font) H / e / é | draft conflicts | valid / valid / root clearance | valid |
| Bút Lụa "Bé Na" | draft conflicts | draft conflicts | draft conflicts |

| # | Severity | Finding | Proposal |
|---|---|---|---|
| R14 | Medium | The shared `cookieShape('heart')` fails the kernel's own draft check at every size tried: 6, 8, 12 and 20 mm, with 128 down to 88 marked corners. The star and circle build. The cause appears to be the heart's sharp top notch, which is the same class as R12. | Fix R12 in the kernel, or give the shared heart a notch radius of at least the draft run, like the backing shapes' `minCornerRadiusMm`. Until then the editor's Clean outlines rounds it: the composed jumpsuit builds after cleaning the heart. |
| R15 | Medium | Joined script text in Bút Lụa (the default font) is rejected with "Draft conflicts" even at 10 mm. Its tapered joins and terminals are exactly the narrow notches and slits of R11–R13. | The same as R11–R13. Text is where users will meet this first. |

**Result (benchmark spec):** the clean jumpsuit had "Bé" (DejaVu, 10 mm, tracking 0.8 mm) and a 5 mm heart added, then the heart's outline was cleaned. The verdict was **"Relief solid valid · volume 11359 mm³"**. The goat stays blocked by R9.

## Fifth follow-up: Codex's local-draft review mode on the benchmarks — 2026-12-13
Reviewed `reliefPreview(..., reviewLocalDraft: true)` (merged from `codex/multilevel-engine` 6f50b8f) against R23.5 §2.3–2.5. Input: the drafts the benchmark spec produces after **Review trace cleanup → Apply to draft**, re-run through the kernel in Node with `pressMm` 2.5 (scratch probe, not committed). Both builds are "Solid for review only": jumpsuit 10,872 mm³, closest root gap 0.0758 mm; goat 14,751 mm³, closest gap 0.0695 mm.

| | Jumpsuit | Goat |
|---|---|---|
| Review rows | 2,599 | 4,621 |
| Below 5° (reductions) | 2,567, all on the primary outline (1 of 10 features) | 4,530 on 7 of 12 features (both outlines and 5 transfer cavities) |
| Above 5° (wider root than nominal) | 32, up to 5.130° | 91, up to 5.408° |
| Below 0.01° | 46 (minimum 0.000267°) | 0 |
| 0.01–1° | 537 | 614 (minimum 0.0259°, on a transfer cavity) |
| 4.9–5° (blend) | 933 | 1,933 |
| Reason text | "Contour crossing or edge collapse" on every row | same |

What is right: reductions are local (most rows are a smooth blend just under 5°), unaffected walls stay at 5°, the root gap is measured on actual roots, and the build is labelled review-only rather than valid.

Findings (proposed corrections; Codex owns the kernel):
- **R16 — near-zero draft is reported as a reduction, not a conflict.** 46 jumpsuit facets are below 0.01° (0.000267° at 4 mm is a 0.00002 mm root offset), i.e. vertical walls. §2.4 requires positive draft *and* says that if draft and crown cannot both be kept, the conflict goes to review for a design decision before export. A wall at 0.0003° is positive only numerically. Proposal: a minimum effective angle (the owner to choose, e.g. 1°) below which a wall is a conflict requiring a decision, not a review row. The goat's lowest walls (0.026–0.7°) are on transfer cavities, where release of fondant also depends on draft.
- **R17 — over-draft rows.** 32 + 91 facets are *steeper* than 5° (up to 5.408°). They are not reductions, so they should be listed separately (or eliminated): the root is then wider than the §2.2 offset, which feeds the root gap, backing and cutter offsets.
- **R18 — reason and remaining gap per row.** §2.5 asks each reduced segment to show location, reason, applied angle and minimum remaining gap. Every row reads "Contour crossing or edge collapse", which is the sweep mechanism, not one of the §2.3 causes (merge, intended opening, self-intersection, documented clearance), and only one global gap is given. Proposal: classify each run by cause and report the local remaining gap; group adjacent facets into one row per wall run (thousands of rows per feature cannot be reviewed — the UI shows the first few).
- **R19 — the jumpsuit reductions sit where the slits are.** The lowest jumpsuit facets cluster around (11.2, 20.4) mm, where the strap meets the body; that is one of the sub-0.75 mm slits that Clean outlines closes. So there are two reviewed routes for the same spot: keep the slit and accept near-vertical walls there (review mode), or close it and keep full 5° everywhere (Clean outlines, 6.93 mm² changed, "Relief solid valid"). The owner should choose per design; the UI offers both and neither is applied automatically.

## Effect on the UI
- Segment- and outline-level treatment assignment is disabled in `selectionCommands` until mixed segment walls are built (kernel returns `unsupported`).
- Exclusion, whole-feature treatment and locking are enabled in the selection model; visible controls stay hidden until preview integration and UI review.
