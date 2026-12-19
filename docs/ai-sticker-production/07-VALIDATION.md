# Validation plan

Run `node --test tools/sticker-check.mjs` for direct codec, geometry search and job checks with Node 26. With dependencies installed, run `npm test` for the full contour and packing suite including manual placement. Run `npm run test:e2e -- stickers.spec.ts` on an isolated CHARM_DEV_PORT for browser recovery and ZIP inspection. See the [branch evidence](../changes/2026-12-18-codex-ai-sticker-production.md) for actual coverage and open gates.

Run npm run typecheck, npm run lint, npm test and npm run build. In Edge open Photo & Stickers, import a synthetic PNG and a JPEG. Compare original bytes after archive recovery. Extract six items using click and lasso, correct a hole, undo and redo, reopen, review on three backgrounds and approve. Verify changed masks invalidate approval. Apply a project preset except one selected item. Inspect dimensions and confirm no native settings were sent.

Check transparent RGB and partial coverage, PNG colour type, pHYs, native versus sampled pixel counts, locked and unlocked inch conversions, multiple islands and crossing rejection. Exercise narrow sheets, rotation, margins, keep-outs, quantities, mixed settings and impossible fits. Independently intersect expanded placed polygons. Compare MediaBox points to SVG mm, visualise PDF and overlay SVG contours at known coordinates. Time six objects and larger batches. Test corrupt inputs and quota errors.

Physical tests are separate and pending per [Cricut assessment](03-CRICUT.md). For later AI work score identical authorised references by task, blind fidelity ranking, exact NFC text, outside-mask pixel difference, edge contamination, peak VRAM, elapsed time, cost and repeat consistency. Record model hashes and category winners only after measurement.
