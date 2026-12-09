# Web CAD

A local-first, browser-based CAD application for FDM 3D printing. Exact OpenCASCADE B-rep geometry
runs in a Web Worker; the UI is React + Three.js. Planned studios: Cookie Cutter Studio, Text & Stamp
Studio, and Bambu Studio-compatible 3MF export (see `docs/ROADMAP.md`).

**Status:** Phase 1 (CAD foundation) is implemented. See `CHANGELOG.md` for what exists and
`docs/TEST_RESULTS.md` for measured results and known limitations.

## Requirements
- Node.js 22 or newer (developed on 26.15)
- A WebGL2 browser (Chrome, Edge, Firefox recent versions)
- Python 3.11+ only for `npm run validate`

## Quick start
```powershell
npm install
npm run dev
```
Open http://localhost:5173. Projects autosave to the browser; use Save (Ctrl+S) for a `.wcad` file.

## Scripts
| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` / `npm run preview` | Production build and local preview |
| `npm test` | Unit and geometry tests (Vitest, real OCCT kernel) |
| `npm run test:e2e` | Playwright end-to-end tests (uses the system Microsoft Edge; set `PW_CHANNEL` to change) |
| `npm run validate` | Exports fixtures and checks them with an independent Python validator |
| `npm run typecheck` | TypeScript, strict |

## Controls
Right-drag orbits, middle-drag pans, wheel zooms to the cursor. Left-click selects, Shift adds,
left-drag on empty space box-selects. M / R / E switch move / rotate / resize. Press `?` in the app for
all shortcuts.

## Layout
```
apps/web            React UI, state, actions
packages/core       math, ids, hashing (no dependencies)
packages/defaults   every manufacturing and modelling default
packages/document   scene model, commands, undo/redo, file format
packages/kernel     OCCT worker, evaluator, exports
packages/render     Three.js viewport
packages/persistence IndexedDB autosave and recovery
packages/io         STL read/write, downloads
tools/validate      independent export validation (Python)
docs/               specification, architecture, requirements, test results
```

Contributors and AI agents: read `AGENTS.md` first.

## Licences
OpenCASCADE (via replicad-opencascadejs) is LGPL-2.1 with exception; see `THIRD_PARTY_LICENSES` and
`docs/FONT_LICENSES.md`. No part made with this app is food-safe by virtue of its geometry.
