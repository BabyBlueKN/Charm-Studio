# Reference benchmark artwork

Two reference pictures supplied by the project owner on 2026-12-13 for the multi-level stamp benchmarks
(assignment §8). Origin and licence were not stated: keep them in this private repository as test
fixtures only and do not redistribute them or ship them in the application.

| File | Picture | Format | Size | SHA-256 |
|---|---|---|---|---|
| `benchmark-teddy-jumpsuit.png` | Teddy jumpsuit (overalls with a bear-face pocket) | PNG, RGB, white background | 1200 × 1200 | `91f1bce5c0b13eac0c78fcba878909d40edb1fe61f0797101a4d8647941008eb` |
| `benchmark-baby-goat.webp` | Sitting baby goat | WebP, RGBA, transparent background, ICC profile | 1200 × 1310 | `5d173b2644dbd8ba29fbf729ad1b18db1b49c103ae25574fc92c75b5078cacfa` |

Both files are stored exactly as supplied.

## Required treatments
**Teddy jumpsuit:** primary outlines use the primary relief target; the bear face and the larger buttons
become hollow transfer regions; button crosses are removed; the tiny crotch snaps are removed; unnecessary
stitching is removed or simplified.

**Baby goat:** character-defining outlines are kept; horns, hooves, eyes and nose become transfer
regions; pink cheek patches and inner-ear patches are excluded; unnecessary shading and texture are
simplified.

## How they are exercised
`apps/web/e2e/benchmarks.spec.ts` drives the experimental relief editor (`?relief`) with the generic
controls only: offline colour segmentation, a role per colour, selection by colour or similar size,
Fill holes, Merge, Exclude, Restore and treatment assignment. No application code knows about these
pictures. Run with `BENCH_SHOTS=<dir>` to save the resulting drafts; the current ones are in
`docs/claude/images/`.

## PR 9 regression scope

Use both references for every image workflow change. Run the development Edge suite for the editor and cookie export plus the production suite for provider and MCP sizing. Keep the other synthetic and legacy regressions. The owner also supplied a PNG encoding of the goat. Set OWNER_GOAT_PNG to its absolute path for an alternate run of the development benchmarks. The two goat encodings have identical alpha in Edge and slightly different RGB values.

Both conventional cookie sets reach approved-by-test STL download. Test acknowledgement does not constitute owner approval. Independent sections and volumes are recorded in docs/TEST_RESULTS.md. The relief editor tests separately verify treatment assignments and display the worker verdict. Both drafts still have local draft conflicts. Red circles mark the affected corners of the first failing entity. No transfer solid or physical qualification follows from an editor pass.
Current status (2026-12-13, schema 14, recorded by the test as a `kernel preview` annotation): both drafts carry
the required treatments.
- **Jumpsuit:** the outlines are reinforced to the 0.5 mm minimum crown, the bear face and buttons are filled
  transfer cavities, and the snaps and short stitch fragments are excluded.
- **Goat:** each horn is merged into one cavity, and the eyes and nose are filled cavities. The cheeks, inner
  ears and shading fragments are excluded.

The kernel preview rejects both with "Draft conflicts with the approved outline" (finding R2c in
`docs/claude/REVIEW_RELIEF_ENGINE.md`).
- In an uncommitted experiment with only that gate removed, the jumpsuit built a valid solid.
- The goat would still be rejected for root clearance: its hooves and horns are drawn against the outline
  (R9, shared walls).

No solid is accepted by the shared engine, so nothing here is geometrically or physically verified.

## PR 9 regression scope

Use both references for every image workflow change. Run the development Edge suite for the editor and cookie export plus the production suite for provider and MCP sizing. Keep the other synthetic and legacy regressions. The owner also supplied a PNG encoding of the goat. Set OWNER_GOAT_PNG to its absolute path for an alternate run of the development benchmarks. The two goat encodings have identical alpha in Edge and slightly different RGB values.

Both conventional cookie sets reach approved-by-test STL download. Test acknowledgement does not constitute owner approval. Independent sections and volumes are recorded in docs/TEST_RESULTS.md. The relief editor tests separately verify treatment assignments and display the worker verdict. Both drafts still have local draft conflicts. Red circles mark the affected corners of the first failing entity. No transfer solid or physical qualification follows from an editor pass.
