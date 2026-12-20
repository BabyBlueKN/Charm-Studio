## Changelog

### 2026-12-18 · AI-STICKER-02 · Photo & Stickers Phase 2

- Added editable instruction proposals, individual masked edits and reconstruction, authorised recreation candidates, generation, OCR-assisted deterministic Vietnamese lettering, upscale and comparison with region overlays. Job v2 migrates v1, records provenance and keeps drafts out of production until approval.
- Added local mock and opt-in HTTP, pinned ComfyUI gateway, cloud and RunPod routing. Shared GPU scheduling, cancellation, proxy contract, usage estimates and setup are documented in [Providers](../ai-sticker-production/08-PROVIDERS.md) and [RunPod](../ai-sticker-production/09-RUNPOD.md).

## Test results

### 2026-12-18 · AI-STICKER-02 · Windows, Node 26.15.0, Chrome

- Self-review, pending Claude review. Synthetic images, local fonts and fake provider responses only. No real endpoint, GPU, licence, storage, physical print or Cricut qualification.
- node --test tools/sticker-check.mjs passed 9/9. npm test -- --configLoader native passed 1,351 tests, 5 skipped, across 150 passing and 3 skipped files in 158.35 s on the final run.
- npm run typecheck passed. npm run lint passed with 0 errors and 6 existing no-explicit-any warnings in e6-slice.ts. 85 change files validated.
- npm run build -- -- --configLoader runner passed in 3.65 s. Vite warned about the deprecated runner, browser module externalization and chunk size. Built HTML retains connect-src 'self'.
- CHARM_DEV_PORT=5392 npm run test:e2e -- stickers.spec.ts -- --output=../../node_modules/sticker-p2-results passed 4/4 in Chrome in 50.2 s with a Vite server started using the runner and cacheDir ../../node_modules/sticker-vite. Includes intercepted same-origin RunPod polling, cost and outside-mask QC.
- Plain npm test and npm run build could not write inherited .vite-temp directories. Plain npm run test:e2e -- stickers.spec.ts could not replace apps/web/test-results. All three returned EPERM, so the successful runs above used alternate loaders or output paths with the same repository configs. No dependency or CSP changes.

### 2026-12-18 · AI-STICKER-02 · Lead verification by Claude with the plain repository commands

- Reran outside the Codex sandbox, with no alternate loaders. `npm run typecheck` passed. `npm run lint` reported 0 errors and the same 6 existing warnings, and 85 change files were valid.
- Review defect fixed: the CSP `connect-src` allowed only `'self'`, so direct RunPod mode and Pod gateways would have been blocked in the browser. The fake-fetch tests could not see this. Now `index.html` and the production CSP plugin allow exactly `https://api.runpod.ai` and `https://*.proxy.runpod.net`, and `apps/web/src/stickers/csp.test.ts` pins that list.
- After the fix: `npm test` passed 151 files (3 skipped) and 1,353 tests (5 skipped). `npm run build` passed, and the built `dist/index.html` carries `connect-src 'self' https://api.runpod.ai https://*.proxy.runpod.net`. `npm run test:e2e -- stickers.spec.ts` passed 4/4 in Chrome.
- Not yet verified: RunPod's CORS response to browser-origin requests, a real worker implementing the `09-RUNPOD.md` contract (none exists yet), real model quality and VRAM, and physical print and Cricut results.