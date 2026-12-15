# Cookie cutter production plan

Owner directive 2026-12-14: the cookie cutter feature is the primary focus until production-ready; other work is deprioritized unless it serves it. This file holds the audit against that directive and the ordered backlog. Live assignments stay in [TASK_QUEUE](TASK_QUEUE.md); measured evidence goes in [TEST_RESULTS](../TEST_RESULTS.md). Manufacturing values come only from [CURRENT_STANDARD](../../reference/charm-cookie-cutter/CURRENT_STANDARD.md) (R23.5 + V7) via `packages/defaults`.

Status words: **Implemented** (code on main) · **Tested** (automated tests) · **Verified** (independent measurement) · **Production-ready** (all gates incl. slicing) · **Planned**.

## Audit of main `635a41d` (lead, 2026-12-14)

| Directive area | Main today | Gap |
|---|---|---|
| Standards (R23.5, V7, 17 mm / 0.50 edge) | Implemented and tested for new sets; defaults centralised in `packages/defaults` | Default 65 mm sizing appears to apply to the traced artwork, not the stamp footprint (R23.5 §1); measured 70.62 mm on PR #9's branch → **CX-06** |
| Mode A text | Implemented (TextSpec, HarfBuzz, Bút Lụa) as a whole-text stamp | No per-character placement, curved text, mixing with image/shape artwork |
| Mode B image | Implemented: PNG/JPG/WebP/SVG trace, background removal, thresholds, smoothing, area edits (remove piece, fill hole) in the import dialog | Edits are raster masks before commit; after commit the artwork is one flat region list |
| Mode C shape | 12 preset shapes (`contours/shapes.ts`) | No polygon/star parameters, Bézier, freehand, booleans, saved custom shapes |
| Unified editable model (§4, §9) | `StampArtwork.detail: ProfileRegion[]` with one `detailMm` for all artwork | **Core gap.** No per-object identity, selection, per-object height, path or node editing, partial path deletion |
| Variable heights (§4.3) | One raised height per stamp | Needs per-entity treatments → PR #9 relief model (see decision below) |
| Undo/redo, persistence | Implemented (Immer-patch history, IndexedDB, schema 13 migrations); unsaved-work protection in PR #6 | Merge PR #6 |
| AI (§6) | Assistant with `set_dimensions` and, for editable designs, `edit_design` (delete, height, move, place, duplicate, make solid, resize, add shape) through the manual editor's operations; draft preview, one undo step | Not yet: replace artwork with generated art (cow face), line cut by description, automatic standards fixes; no live-model evaluation yet |
| Accuracy (§7) | Exact OCCT B-rep is the source; validator in `tools/validate` | No consolidated measured baseline against the 0.05 / 0.10 mm targets → **CX-07** |
| Performance (§8) | Kernel in worker, stale-job cancel, perf e2e exists | No baseline against the directive's targets → CX-07 (worker timings) + Claude (browser) |
| Export | Geometry-only STL/3MF; Bambu 3MF path historical | P1 slicing gates open; printing on hold |

### Existing asset: PR #9 relief engine (held)

`codex/multilevel-engine` (9.2k lines, draft) already builds most of the §9 model: persistent IDs per entity, glyph, contour and segment; per-entity treatments (raised height, hollow, recessed); split edges keep IDs; edge offsets; revision-checked worker previews; global undo. It targets schema 16 and Handle V6.1, has open engine findings R1 (features nested in counters rejected) and R2b (traced chamfered counters rejected), and is not wired into the visible UI. Rebuilding this from scratch would duplicate months of work.

**Owner approved 2026-12-14 [O]:** build on it as recommended below. Lead additions: the design lives on each stamp (`StampArtwork.design`), and entities can be strokes (centreline + width) as well as regions, so part of a line can be deleted. Landed as schema 14 in `packages/document/src/design.ts` (PR #23).

**Recommendation (now adopted):** make the PR #9 relief document model the foundation of the unified editor: port it onto main as schema 14 (migrating 13, preserving V6.0/V6.1/V7 sets), V7 only for new sets, fix R1/R2b first, and drop PR #9's unrelated manufacturing-profile and native-job parts from the port. Alternative: a new minimal object model on main (faster first demo, throws away the engine work and its tests).

## Backlog

**P0 — production readiness (now)**
1. CX-06 stamp footprint / cutter bore sizing to R23.5 §1. *Accepted, PR #21*: teddy 70.62 → 65.00 mm; requested 80 mm bore 80.00 mm; browser solve 2.4–3.5 s (follow-up: seed from last ratio).
2. CX-07 accuracy + timing baseline. *Accepted, PR #22*: every cutter, stamp and V7 dimension within 0.05 mm; STL watertight, 1:1 within 0.0047 mm. Turn footprint skips into assertions after #21.
2b. **Performance gap (measured):** teddy stamp solid 7.9–13.3 s, export 6.1–9.0 s (loaded machine); target < 5 s each. Profile and optimise (Codex when an account frees). Lead rerun 2026-12-14 (Node, `ACCURACY=1`, machine busy with Codex): teddy SVG stamp 12.2 s (first case, may include kernel warm-up), PNG stamp 5.0 s; cutter 3.6 / 2.7 s; export 5.8 / 3.5 s at 0.005 mm tessellation; text stamp 2.5 s; heart/star stamps 0.5–1.8 s. Leads: stamp time scales with traced detail (draft/fillet per region), export with the very fine tessellation tolerance; check whether a coarser preview tessellation plus exact export only on demand meets 1:1 within 0.05 mm.
3. Green CI on main after CX-01 (run 49359168849), then merge PR #6 (unsaved-work protection). *Claude.*
4. Browser perf baseline against §8 targets (`PERF=1 npx playwright test perf --headed`). *Claude, after CX-05 ports or with 5173 free.*
5. Fix whatever CX-07 finds outside tolerance. *Next Codex wave.*

**P1 — unified manual editing (after owner decision)**
6. ~~Schema 14 design model~~ done (PR #23). Port the PR #9 kernel relief preview to consume `CookieDesign` (strokes flattened with `strokePolylines`), generate `detail`/`silhouette` from the design. 7. Fix R1 nested features, R2b chamfered counters (Codex). 8. Object panel, click/box selection, move/rotate/scale/duplicate/delete with numeric fields: **built** (design map click/Shift selection, centre/size/rotate fields, duplicate, delete; `state/designOps.ts`); box selection and viewport selection pending. 9. Per-object height: **built** — `designArtwork` + per-detail heights in `debossStamp`, measured on the B-rep (PR #23). Recessed pieces and per-treatment draft not yet built; multi-select height built. 10. Path ops in `contours`: split, span delete with side choice, join, close — done (`paths.ts`, PR #23); trim and extend pending. 11. Fill hole / hollow / outline↔solid: fill holes (make solid) **built**; hollow and outline↔solid pending. 12. Add text, image, shape into an existing design: **built** (text worker, contour worker, cookie shapes); whole-design resize built. 13. Jumpsuit acceptance scenario: **passes in Chrome** (`e2e/jumpsuit.spec.ts`, all 18 steps, 3.0 min; TEST_RESULTS 2026-12-14). Open against the directive: piece edits take 5-6.7 s in Chrome (target < 1 s preview), import 13.4 s (target < 3 s), 32 details below 0.5 mm after thickening; cut points are clicked on the map (no zoom or numeric entry).

**P2** better vectorization, node editing, booleans/mirror/split, custom shape library, incremental regeneration. **P3** AI commands mapped 1:1 onto the P1 command set, standards-aware validation loop. **P4** regression expansion, slicer gates (P1 profiles), physical prints when the owner approves.

## Owner inputs needed

- Approve the PR #9 foundation recommendation above (blocks P1).
- ~~Add the jumpsuit image to `fixtures/artwork/`~~ done 2026-12-14: `jumpsuit.jpg` and `goat.png` supplied by the owner (item 13 unblocked).
