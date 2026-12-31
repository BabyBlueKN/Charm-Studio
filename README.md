# Charm Studio

**Project coordination** — Start with [the leadership handover](docs/handover/PROJECT_HANDOVER.md), [team rules](AGENTS.md) and [review queue](docs/management/TASK_QUEUE.md). For new matched sets consult the [active manufacturing standard](reference/charm-cookie-cutter/CURRENT_STANDARD.md). P1 exports remain geometry-only pending verification. Hold printing.

A local-first, browser-based CAD application for FDM 3D printing. Exact OpenCASCADE B-rep geometry
runs in a Web Worker; the UI is React + Three.js. It includes Cookie Cutter Studio (stamps, cutters
and handles from artwork), Text & Stamp Studio (fonts, Vietnamese text, backing shapes), parametric
sketches and features, a printer and filament catalog with print optimisation, Bambu Studio 3MF project
export, and a photorealistic render mode.

**Status:** Phases 0–10 implemented (`docs/ROADMAP.md`). `CHANGELOG.md` lists what exists,
`docs/TEST_RESULTS.md` the measured results and known limitations, `docs/RELEASE_CHECKLIST.md` the
state of the 1.0 release.

## Requirements
- Node.js 22 or newer to build and run; the unit tests need a Node with the Web Locks API (current LTS; developed on 26.15)
- A WebGL 2 browser: tested in Microsoft Edge, Google Chrome and WebKit (see `docs/TEST_RESULTS.md`, Phase 10)
- Python 3.11+, FreeCAD and Bambu Studio only for `npm run validate`

## Quick start
```powershell
npm install
npm run dev
```
Open http://localhost:5173 (set `CHARM_DEV_PORT` to run a second worktree on another port; `npm run test:e2e` follows it). Projects autosave to the browser; use Save (Ctrl+S) for a `.wcad` file.

## Scripts
| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` / `npm run preview` | Production build (`apps/web/dist`) and local preview |
| `npm test` | Unit and geometry tests (Vitest, real OCCT kernel) |
| `npm run test:e2e` | Playwright end-to-end tests (system Microsoft Edge; `PW_CHANNEL` changes it, `PW_BROWSERS=all` adds Chrome, Firefox and WebKit) |
| `npm run test:e2e:prod` | Builds, serves the build with the production CSP and runs the release smoke test |
| `npm run clips` | Records the short clips of the tools in the real app ([TOOL_CLIPS](docs/design/TOOL_CLIPS.md)) |
| `npm run validate` | Exports fixtures and checks them independently (FreeCAD, trimesh, real Bambu Studio slicing) |
| `npm run typecheck` | TypeScript, strict |
| `npm run lint` | ESLint, including the module-boundary rules of `docs/ARCHITECTURE.md` §3; change notes; American spelling in shown texts |

Deployment: `docs/DEPLOYMENT.md`. Security review: `docs/SECURITY_REVIEW.md`.

## Controls
Right-drag orbits, middle-drag pans, wheel zooms to the cursor. Left-click selects, Shift adds,
left-drag on empty space box-selects. M / R / E switch move / rotate / resize. Press `?` in the app for
all shortcuts.

## Layout
```
apps/web              React UI, state, actions, workers for artwork, text and export
packages/core         math, ids, hashing (no dependencies)
packages/defaults     every manufacturing and modelling default
packages/document     scene model, commands, undo/redo, file format and migrations
packages/sketch       2D sketches, constraint solver, profiles
packages/kernel       OCCT worker, evaluator, exports, measurement
packages/render       Three.js viewport, materials, photorealistic renderer
packages/persistence  IndexedDB autosave and recovery
packages/contours     image/SVG import, tracing, thickening, stamps and cutters (2D)
packages/typography   fonts, shaping, text layout
packages/catalog      Bambu printers, filaments and presets; plates
packages/printopt     feature regions and print strategies
packages/bambu3mf     Bambu Studio project export
packages/io           STL read/write, downloads
tools/                validation, catalog extraction, Bambu Studio checks
docs/                 specification, architecture, requirements, test results
```

Contributors and AI agents: read `AGENTS.md` first.

## Licence
Charm Studio is free software under the GNU Affero General Public License, version 3 only
(`AGPL-3.0-only`); see [LICENSE](LICENSE). Copyright (C) 2026 the Charm Studio contributors.
If you run a modified version for other people over a network, AGPL section 13 requires offering them
its source.

Third-party components keep their own licences, all compatible with AGPL-3.0: OpenCASCADE (via
replicad-opencascadejs) is LGPL-2.1 with exception, the bundled Bambu Studio preset files are AGPL-3.0
data, and the rest are MIT, ISC, Apache-2.0 or BSL-1.0. Fonts are separate files under their own
licences. See `THIRD_PARTY_LICENSES` and `docs/FONT_LICENSES.md`. No part made with this app is
food-safe by virtue of its geometry.

## R23.3 coupons

Run `tools/validate/.venv/Scripts/python.exe tools/charm_coupons.py trial.zip` after installing tools/validate/requirements.txt. Use --help for variant choices. Each ZIP contains one joint with two half pins and a verification manifest. Inspect bed placement, bridges and clearances before trial use. No integrated mount or physical approval.

## Charm P1 workflow

Use From picture for PNG, JPEG or SVG, or create a text stamp. Expand Part standard in the inspector to compare and switch one part at a time. Check each mating part separately. In Export for Bambu Studio, projects containing P1 parts download a ZIP of geometry-only 3MF files grouped by role. Import into native presets, arrange on the bed and inspect the process targets. Single-solid stamps do not encode the backing and artwork as distinct materials.

See [Local dimension assistant](docs/CHARM_ASSISTANT.md) for optional setup and limitations.
