## Changelog

### 2026-12-29 Cookie set slice checks

The checker now records nozzle settings and extruded volume separately for each printing tool. It uses each plate's own configuration and checks the brim against the part label when available.

The checker follows the 3MF instance label from the exported root through the saved settings and G-code. Equal sizes and repeated names no longer cause one object to stand in for another. Missing, duplicate or unknown identities fail the check.

## Test results

### 2026-12-29 Cookie set slice checks

Four regression tests failed before the fixes. An idle tool changed the reported temperature, a newly selected tool inherited a temperature, two equal parts matched the same root, and missing identities went unreported.

After the fixes, `npx vitest run tools/bambu/cookieFacts.test.ts --maxWorkers=1` passed all 8 tests with synthetic G-code and metadata. ESLint passed on the three changed TypeScript files. `git diff --check` passed. No browser, full suite, native slice or physical print was run.
