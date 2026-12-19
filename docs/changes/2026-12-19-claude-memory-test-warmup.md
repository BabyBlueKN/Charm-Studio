## Changelog

### 2026-12-19 Memory test: texture warm-up

`hardening.spec.ts` "memory stays bounded" now uses the second round as the texture reference, as it already did for shader programs. One texture can first appear in round two (9 then 10 every round after), which failed PRs 132 and 134 in CI and `main` locally without any leak. A later round must still match round two exactly, so real growth still fails.

## Test results

### 2026-12-19 Memory test: texture warm-up, Chrome

- Before: `main` failed locally (textures 9, then 10 in rounds 2 to 6; geometries flat at 9; JS heap 20.7 to 22.2 MB), the same failure as PR 132 and 134 in CI.
- After: `hardening.spec.ts` 7 passed locally.
