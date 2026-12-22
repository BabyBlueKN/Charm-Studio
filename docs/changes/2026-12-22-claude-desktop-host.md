## Changelog

### 2026-12-22 - Host Charm Studio on the owner's own PC, for their own devices

- New `npm run host` (`tools/host.mjs`): hands out the built app on this PC, to be shared with `tailscale serve`. Only finished files, for reading; no assistant, MCP or keys; source maps and hidden files are left out. A request by another name is answered only when Tailscale names who is signed in. Steps in [DEPLOYMENT](../DEPLOYMENT.md).
- The nginx example in DEPLOYMENT sent the page's Content-Security-Policy with every file. With that a worker cannot start the geometry kernel, so it now goes with the page only.
- The AI features do not work through it yet: they accept requests from the PC itself only.

## Test results

### 2026-12-22 - Hosting server, Windows

- `tools/host.test.ts`: 4 tests pass (files and types, no path out of the folder, no hidden file, source map, assistant or writing; another name only with a Tailscale login; no build).
- `smoke.spec.ts` in Chrome on the production build through `tools/host.mjs`: passes. It failed twice first: the kernel could not start while the policy header went with worker files, and the question for the AI helper gave a 404.
- Typecheck, ESLint and build pass. The server listens on 127.0.0.1 only; the OCCT module is sent as 7.3 MB.
- NOT RUN: through `tailscale serve` itself, or from another device.
