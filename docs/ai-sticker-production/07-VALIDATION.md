# Validation plan

Run `node --test tools/sticker-check.mjs` for direct codec, geometry search and job checks with Node 26. With dependencies installed, run `npm test` for the full contour and packing suite including manual placement. Run `npm run test:e2e -- stickers.spec.ts` on an isolated CHARM_DEV_PORT for browser recovery and ZIP inspection. See the [branch evidence](../changes/2026-12-18-codex-ai-sticker-production.md) for actual coverage and open gates.

Run npm run typecheck, npm run lint, npm test and npm run build. In Edge open Photo & Stickers, import a synthetic PNG and a JPEG. Compare original bytes after archive recovery. Extract six items using click and lasso, correct a hole, undo and redo, reopen, review on three backgrounds and approve. Verify changed masks invalidate approval. Apply a project preset except one selected item. Inspect dimensions and confirm no native settings were sent.

Check transparent RGB and partial coverage, PNG colour type, pHYs, native versus sampled pixel counts, locked and unlocked inch conversions, multiple islands and crossing rejection. Exercise narrow sheets, rotation, margins, keep-outs, quantities, mixed settings and impossible fits. Independently intersect expanded placed polygons. Compare MediaBox points to SVG mm, visualise PDF and overlay SVG contours at known coordinates. Time six objects and larger batches. Test corrupt inputs and quota errors.

Physical tests are separate and pending per [Cricut assessment](03-CRICUT.md). For live model comparisons score identical authorised references by task, blind fidelity ranking, exact NFC text, outside-mask pixel difference, edge contamination, peak VRAM, elapsed time, cost and repeat consistency. Record model hashes and category winners only after measurement.

## Phase 2 regression checks

See the [Phase 2 evidence](../changes/2026-12-18-codex-ai-sticker-phase2.md). Run npm test -- apps/web/src/stickers packages/core/src/gpuRemote.test.ts and the sticker Playwright spec on an isolated port. Use synthetic fixtures only. No real keys, endpoint calls or model downloads are required.

In Review verify that a provider returning changes outside the selection fails QC while the final composite preserves every protected byte. Check both Vietnamese NFC forms, accent placement on an arc, missing-glyph refusal and spelling before approving. Reopen an edited job and confirm approval is revoked by any further change. Inspect the ZIP for draft separation. Compare working dimensions, native PPI and export resampling.

For the GPU client, check that two different workloads on one endpoint serialize and a second endpoint runs independently. Cancel after submission and confirm the job-specific cancellation request. Simulate a lost response, a failed job, payload overflow and a proxy retry. Inspect job JSON for credentials and validate timing and cost against fixtures. Review the [deployment gates](09-RUNPOD.md) before a live test.
