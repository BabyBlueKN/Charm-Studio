# 15. Roadmap

Phase numbers follow the brief, 0 to 10. Roadmap ids `W-41` onward are free today but must be assigned in `TASK_QUEUE.md` by Claude.

**Before anything:** the owner decides whether this moves ahead of cookie-cutter milestone C4 ([00](00-EXECUTIVE-SUMMARY.md)).

```mermaid
flowchart LR
  P0[0 Ground rules] --> P1[1 Mesh engine] --> P2[2 Document and import] --> P3[3 Straight cut]
  P3 --> P4[4 Joints] --> P5[5 Curved cuts] --> P6[6 Find parts] --> P7[7 Fit and export]
  P7 --> P8[8 Print better] --> P10[10 Hardening and release]
  P6 --> P9[9 Special joints] --> P10
```

**First useful version: phases 0 to 4** plus plain part export: open a figure, cut head or limbs, add pegs, save parts. **The owner's main wish, hair and dress apart by themselves, arrives with phases 5 and 6.** Spike S1 ran on 2026-12-16: 4 of 6 figures have no crossings, 2 have tiny ones; other models and painted areas still need testing.

## Spikes before building

| | Question | Pass |
|---|---|---|
| S1 | Curved cut without crossings | 0 crossing triangles on the six figures' hair; all other gates pass. **Not fully passed:** 4 crossings of at most 0.0014 mm on 2 figures, and crumbs to remove ([06](06-GEOMETRY-ENGINE-ARCHITECTURE.md)) |
| S2 | Manifold in the browser, 1M triangles | Targets in [14](14-BENCHMARK-AND-VALIDATION-PLAN.md) or a written new target |
| S3 | Print the joint test piece on the A1 | Owner reports which gap fits |

If the method fails on other models, port or wrap DiskScissors, or ship phase 5 with flat and height-field cuts only and say so.

## Phases

### 0. Ground rules
- **Scope:** decision record for two kinds of geometry; amend `AGENTS.md` rule 1; resolve Manifold in `ARCHITECTURE.md:20` and `DECISIONS.md:44`; own test models; spikes.
- **Needs:** owner decisions. **Files:** `docs/`, `tools/`.
- **Accept:** rules do not contradict each other; models have licences; spike reports with raw numbers.
- **Independent check:** Codex reruns the spikes from the README alone.
- **Risk:** S2 too slow. **Done:** go or no-go written for phase 5.

### 1. Mesh engine
- **Scope:** `packages/mesh`: worker, client, check, repair steps 1-4, section, plane cut, gates.
- **Needs:** 0. **Files:** `packages/mesh/**`, root workspace entry, licence files.
- **Tasks:** client with project id and revision; memory release; error codes; gate self-test.
- **Accept:** B1, B2, B8, B9 pass; every planted fault caught; cancel within 1 s.
- **Independent check:** gates re-implemented by the other agent from [14](14-BENCHMARK-AND-VALIDATION-PLAN.md).
- **Speed:** 1M plane cut 3 s. **Risk:** new Manifold major version; memory. **Done:** no UI, all tests green.

### 2. Document and import
- **Scope:** schema 15, asset store, ZIP project, GLB/OBJ/3MF/STL import, size question.
- **Needs:** 1. **Files:** `document`, `persistence`, `io`, `render`, import screen.
- **Accept:** schema 14 files open unchanged; colours, UVs and names survive; opening a file during a job never mixes projects (R19); hostile ZIP and giant textures refused.
- **Independent check:** files made by Blender and Bambu Studio, not by our writer.
- **Speed:** 1M open and check 3 s. **Risk:** data loss in migration. **Done:** save, reload and undo work with a 40 MB model.

### 3. Straight cut
- **Scope:** cut, preview, choose limbs, parts list, apart view, X-ray, measure; edit later.
- **Needs:** 2. **Files:** `packages/split`, `apps/web/src/split`, `render`.
- **Accept:** R3, R4, R13, R15; a first-time user test; no button moves.
- **Independent check:** B2 wrist cut compared with a cut in Blender.
- **Speed:** preview 30 frames/s. **Risk:** limited cut takes a wrong piece. **Done:** one cut equals one undo step.

### 4. Joints
- **Scope:** plain, pegs, key, loose peg, magnet, dovetail; placement; test piece.
- **Needs:** 3, S3. **Files:** `packages/mesh/src/joints`, `packages/split/src/joints`, `defaults`.
- **Accept:** R12, R18; measured gap within 0.02 mm of the setting; sizes say "not tested".
- **Independent check:** gap measured by sampling, not by the code that made it; then a print.
- **Speed:** placement 1 s per cut. **Risk:** values wrong for the owner's printer. **Done:** owner has assembled one printed part pair.

### 5. Curved cuts
- **Scope:** draw, loop, crease loop, edit points, height field, nearest-surface cut.
- **Needs:** 4, S1. **Files:** `mesh/src/surface`, analysis worker, `apps/web/src/split`.
- **Accept:** R5, R6, R17; hair on six figures with 0 crossings; refusal names the place.
- **Independent check:** crossing test by a second method.
- **Speed:** 10 s at 700k. **Risk:** highest of the project. **Done:** neck, wrist and hair work on B2-B5.

### 6. Find parts
- **Scope:** colour regions, shape regions, brush, merge, smooth, lock, split all; assistant tools in [12](12-MCP-INTEGRATION.md).
- **Needs:** 5. **Files:** analysis worker, `apps/web/src/ai`, `tools/charm-mcp.mjs`.
- **Accept:** R7, R8, R16, R17; all of it works with no assistant.
- **Independent check:** hand labels made before the results are seen.
- **Speed:** 8 s at 700k. **Risk:** gold crown on gold hair; picture transfer limits. **Done:** hair, face and dress separated on the six figures after at most two corrections.

### 7. Fit and export
- **Scope:** fit check, turning, grid, jigsaw edge, labels, plates, gates, assembly sheet.
- **Needs:** 4; jigsaw uses 5. **Files:** `split`, `catalog`, `bambu3mf`, `io`.
- **Accept:** R9, R14; A1 and X2D projects reopen in Bambu Studio with equal sizes and filaments.
- **Independent check:** reopen with a reader we did not write.
- **Speed:** plan in 10 s. **Risk:** wrong second-nozzle limits. **Done:** B10 and B11 on both printers.

### 8. Print better
- **Scope:** plan search, comparison cards, colour split, slicer helper.
- **Needs:** 7. **Files:** `split/src/search`, `printopt`, `tools/slicer-helper`.
- **Accept:** R10, R11; "do not split" always listed; top three sliced; our estimate's error reported.
- **Independent check:** totals recalculated from the sliced files.
- **Speed:** five plans in 30 s before slicing. **Risk:** estimates rank wrongly. **Done:** report on B1-B15, including where splitting was worse.

### 9. Special joints
- **Scope:** socket, inlay, snap-lock, screw and insert, hollow with drain holes, hinge, ball joint, motion test, own joint shapes.
- **Needs:** 5, 6. **Files:** `mesh/src/joints`, `mesh/src/hollow`.
- **Accept:** R20; no collision in the set range; lowest wall shown.
- **Independent check:** printed samples.
- **Speed:** 5 s per joint. **Risk:** fit and wear. **Done:** each type is printed or says "not tested".

### 10. Hardening and release
- **Scope:** full suite, accessibility, help, memory, optional browser AI test.
- **Needs:** 8; 9 may follow later. **Files:** tests, `docs/user`.
- **Accept:** full suite, all targets met or changed openly; first-time user finishes alone.
- **Independent check:** Codex review of the release evidence.
- **Risk:** large files on weak computers. **Done:** owner accepts after a printed figure.

## Moving over

- Schema 14 to 15 only adds. Keep the last schema 14 build available.
- Hide the workspace behind a setting until phase 4 is accepted.
- W-23 to W-26: orientation (W-24) feeds phase 7, native-part splitting (W-25) keeps its OCCT path and shares the plan, joints and screens. Claude maps the ids in phase 0 so nothing is built twice.

## Working together

Claude leads, reviews and commits. Codex gets bounded tasks ([18](18-CODEX-ENGINEERING-TASKS.md)). One task, one worktree, one branch, no overlapping paths. Phases 1 and the document part of 2 can overlap after the types in [11](11-DOCUMENT-SCHEMA-AND-API.md) are agreed; 7 and 9 can overlap if `mesh/src/joints` belongs to 9 only.
