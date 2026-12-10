# Security review (Phase 10, 2026-12-10)

Scope: the web app and its packages as of Phase 10. Method: reading the code paths that handle outside
input, automated checks (`npm audit`, lint, tests that feed broken input), and the production CSP test.
This is a self-review by the agent that wrote the code, not an independent audit.

## Threat model

Everything runs in the browser; there is no server, account or network API. The risks are hostile or
broken files the user opens (projects, PNG, SVG, fonts), resource exhaustion from such files, and script
injection through content shown in the page.

## Findings and status

| Area | Check | Result |
|---|---|---|
| Script injection | No `innerHTML`, `dangerouslySetInnerHTML`, `eval` or `new Function` in app or package code (searched). Text from files (names, SVG, font names) is rendered as React text. | OK |
| SVG | Parsed by our own parser into geometry (`contours/svg.ts`); never inserted into the DOM, no external references fetched. Limits: 20 MB, 50 000 elements, 2 000 000 points. | OK |
| PNG and other images | Decoded with `createImageBitmap` in a worker (or on the page where workers cannot draw). Limits: 100 MB file, 16 megapixels. | Fixed in Phase 10: the file size is now checked before the file is read (it was only checked after decoding). |
| Projects (.wcad) | JSON parsed, validated field by field, migrated; unknown future schemas refused. Limit 64 MB. | Fixed in Phase 10: the size is checked before reading the file into memory. Tests: broken JSON, future schema and foreign JSON are refused without changing the open design. |
| Autosave | A corrupt IndexedDB record is skipped at startup (test). | OK |
| Fonts | Parsed in a worker by HarfBuzz; 30 MB limit; user fonts stay in IndexedDB and are never written into project files. | OK |
| Geometry | Sketch sizes (600 points, 750 constraints), pattern counts (200), loft sections (20), feature lists (100) and coordinates are bounded; long kernel jobs time out and the worker restarts. | OK |
| Kernel failure | A worker crash restarts it and rebuilds the design from the document; a second crash on the same design is reported instead of looping. | Added in Phase 10 (test) |
| Content Security Policy | `default-src 'self'`, scripts only from the app plus `'wasm-unsafe-eval'` for WebAssembly, `object-src 'none'`, `base-uri 'none'`. The production build allows connections only to its own origin (the development server also needs `ws:` and localhost for hot reload). | Tightened in Phase 10; the smoke test runs the build under it with no violations |
| `style-src 'unsafe-inline'` | Needed for React style attributes. No user-controlled CSS is applied. | Accepted |
| Dependencies | `npm audit`: 0 known vulnerabilities (production and development, 2026-12-10). Production licences: MIT, ISC, Apache-2.0, BSL-1.0, LGPL-2.1 (OCCT); listed in `THIRD_PARTY_LICENSES`. | OK |
| Bundled data | Bambu Studio preset files (AGPL-3.0 data). | Open licence question for the owner, not a security issue |
| Downloads | Exports are created as Blobs and saved with sanitised file names (control and path characters removed). | OK |
| Storage isolation | Each tab owns its autosave (Web Locks); another tab's record is only touched after proving that tab is gone. | OK (tests in `app.spec.ts`) |

## Not covered

- No independent penetration test or fuzzing campaign. The parsers have unit tests with malformed input
  but were not fuzzed.
- A hosting provider's headers (HSTS, `frame-ancestors`) depend on the deployment; see `DEPLOYMENT.md`.
