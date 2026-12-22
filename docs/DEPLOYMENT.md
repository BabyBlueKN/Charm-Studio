# Deployment

Charm Studio is a static web application: after the build there is no server code. Everything (geometry
kernel, artwork tracing, text, export) runs in the visitor's browser, and projects are kept in the
browser's IndexedDB or saved as files.

## Build

```powershell
npm ci
npm run lint
npm run typecheck
npm test
npm run build            # output: apps/web/dist
npm run test:e2e:prod    # serves dist/ with the production CSP and runs the smoke test
```

The same steps run in GitHub Actions on every push and pull request (`.github/workflows/ci.yml`). Pushing a
tag `v*` also keeps `apps/web/dist` as a build artifact for 90 days. Deploying to a host is deliberately a
manual step, so nothing is published without the owner choosing to.

`npm run validate` (FreeCAD, trimesh and the installed Bambu Studio) does not run in CI; run it on the
development machine before a release.

## Hosting requirements

Any static host works (GitHub Pages, Netlify, Cloudflare Pages, S3 + CloudFront, nginx). The app must be
served over HTTPS (Web Locks, file pickers and workers need a secure context) from the site root, or
rebuilt with Vite's `base` option for a sub-path.

| Requirement | Why |
|---|---|
| `.wasm` served as `application/wasm` | Streaming compilation of the OCCT (22.9 MB) and HarfBuzz (0.4 MB) modules |
| Long cache for `assets/*` (file names are content-hashed), no cache for `index.html` | Fast repeat loads, immediate updates |
| Compression (gzip or brotli) | gzip shrinks the OCCT module from 22.9 MB to 7.2 MB |
| Optional: a `Content-Security-Policy` header equal to the `<meta>` policy in `dist/index.html` | The meta tag already applies it; a header also covers `frame-ancestors`. Send it with the page only: a worker follows the header of its own file, and the geometry kernel does not start in a worker with these rules (`npm run host` failed so, 2026-12-22) |

Example nginx block:

```nginx
location / {
  root /srv/charm-studio/dist;
  try_files $uri /index.html;
  types { application/wasm wasm; }
  location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
  location = /index.html {
    add_header Cache-Control "no-cache";
    add_header X-Content-Type-Options nosniff;
    add_header Referrer-Policy no-referrer;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
  }
  add_header X-Content-Type-Options nosniff;
  add_header Referrer-Policy no-referrer;
}
```

## On the owner's desktop PC, for their own devices

The owner hosts the app on their own PC and opens it from their other devices through [Tailscale](https://tailscale.com), a private
network they sign in to (decided 2026-12-22). Nothing is public, and no router or firewall port is opened.

```powershell
npm ci
npm run build
npm run host                       # http://127.0.0.1:4180, on this PC only
tailscale serve --bg 4180          # once: gives the app an https address on the private network
```

`tailscale serve` shows the address, `https://<PC name>.<network name>.ts.net`; the first time it may ask to turn on HTTPS
certificates for the network. `tailscale serve status` shows what is shared, and `tailscale serve reset` ends it.

`tools/host.mjs` hands out the finished files of `apps/web/dist` and nothing else. It has no assistant, MCP or keys, so the AI features
do not work through it: those still need the app opened on the PC itself (`npm run mcp`). It answers a request made to another name than
this PC's own only when Tailscale says who is signed in, so turning on Tailscale **Funnel** (which is public) by mistake shows a
refusal, not the app. Do not use Funnel.

After an update: `git pull`, `npm ci`, `npm run build`, then start `npm run host` again; it keeps serving the build it started with.

Designs stay in the browser of each device, and separately for each address: a design made at `127.0.0.1` is not at the `ts.net` address.
Save the design as a file to move it.

## Before publishing

- Decide the open licence question about the bundled Bambu Studio preset files (AGPL-3.0 data,
  `THIRD_PARTY_LICENSES`). A public deployment distributes them.
- Run the release checklist (`docs/RELEASE_CHECKLIST.md`).

## Data and updates

Projects stay in the visitor's browser. A new version reads projects of every earlier schema (migrations in
`packages/document/src/serialize.ts`); a project saved by a newer version is refused with a message rather
than misread. Clearing site data removes autosaves, so users should keep `.wcad` files of important work.
