# AGENTS.md — instructions for AI coding agents (Codex, Claude, others)

## Leadership and engineering assignments

The owner retains final authority. Claude leads planning, architecture, research, coordination, review and releases. Codex executes Claude-delegated or owner-authorized engineering work, including investigations, implementation, optimization, tests and requested independent evaluations. Flag risks and recommend improvements without overriding approved direction. This directive governs agent roles even where older briefs describe a single autonomous lead.

Read the [handover](docs/handover/PROJECT_HANDOVER.md), [queue](docs/management/TASK_QUEUE.md) and [collaboration protocol](docs/development/AGENT_COLLABORATION.md). Claim an ID and isolate files before editing. Preserve concurrent work. Return the structured report and evidence for Claude review. Require independent review before significant integration. Rule 13 removes repeated owner permission for routine Git actions while retaining review, test and release gates. Keep secrets, local settings and unpublished owner data out of this public repository.

Shared project memory (state, decisions, known issues, last handoff) is in [docs/memory/INDEX.md](docs/memory/INDEX.md). Read it at session start; propose memory updates in your completion report.

Read this file fully before changing anything. It preserves the non-negotiable requirements of this project.
Full spec: `docs/SPEC_ORIGINAL.md` (verbatim, never edit). Numbered requirements: `docs/REQUIREMENTS.md`.

## Shared Charm manufacturing standard (effective 2026-12-12)
For any cookie-cutter, stamp, handle, DuoLock, printer-profile or 3MF task, first read [reference/charm-cookie-cutter/CURRENT_STANDARD.md](reference/charm-cookie-cutter/CURRENT_STANDARD.md) and the linked R23.5 + Handle V7.1 standard and P1 release gates in full. This is the current owner-approved manufacturing authority for Claude and Codex. The legacy geometry and priority printer rows below and older docs/code may conflict; use the new standard as the target and migrate defaults/tests explicitly rather than silently changing saved projects. P1 requires complete native printer-specific profiles and actual slicing validation; unverified exports must be geometry-only with documented settings. Read the reference package status before assuming binary CAD/3MF files exist. Do not claim physical qualification or print readiness without evidence.

## Standard changes must ship in the program

Everyone changing a manufacturing standard, including Claude and Codex, must implement the affected behavior in the same pull request. Update the active reference, packages/defaults, creation workflows, inspector, kernel and export logic as applicable. Preserve saved dimensions through versioned migrations. Test the normal new-project workflow against the revised values, verify generated geometry and record evidence and open gates in docs/TEST_RESULTS.md and docs/CHARM_TRACE.md. Keep unimplemented proposals marked pending until the program and tests agree. Check the merged default branch before declaring the update delivered.

## What this is
A professional, local-first, web-based CAD application for FDM 3D printing, with first-class Cookie Cutter Studio, Text & Stamp Studio, and Bambu Studio-compatible 3MF export. Production-quality, long-term. Not a prototype, not an STL toy.

## Hard rules
1. **Exact geometry is the truth.** OCCT B-rep in `packages/kernel` is the source of manufacturing dimensions. Never measure or export from display meshes. A 3D model opened from a file (GLB, OBJ, STL) has no exact solid: there the stored triangles are the truth. It is never repaired, simplified or scaled without the user choosing that, and it is cut only by `packages/mesh`, whose gates must pass.
2. **Millimetres** everywhere internally. Degrees in documents/UI, radians only inside math/kernel.
3. **No heavy work on the UI thread.** Kernel runs in a Web Worker. Cancel stale jobs.
4. **No placeholder UI.** Every visible control must work. Hide unfinished workspaces.
5. **All manufacturing defaults live in `packages/defaults`.** Never hard-code them in algorithms. Never hard-code sample-design dimensions in generic code.
6. **Geometry settings stay separate from printer settings.**
7. **Never silently change user-defined critical dimensions** or destroy artwork to satisfy a constraint. Warn and offer alternatives.
8. **Never claim** a feature is done, a test passed, a slicer accepted a file, or a physical print succeeded unless it actually happened. Record real evidence in `docs/TEST_RESULTS.md`.
9. **Never label parts food-safe** based on geometry or print validation.
10. Respect module boundaries (see `docs/ARCHITECTURE.md` §3). `render` never imports kernel internals; `kernel` never imports React/Three.
11. Every bug fix gets a regression test where practical. Test non-default parameters, not just defaults.
12. Native project files are versioned; any schema change needs a migration + test.
13. Commit each completed milestone separately. Record each change in its own `docs/changes/<YYYY-MM-DD>-<branch>.md` (sections `## Changelog` and `## Test results`; see `docs/changes/README.md`), not by editing `CHANGELOG.md` or `docs/TEST_RESULTS.md` directly, so parallel branches never conflict there. Those two files stay the project's records: a change file is the change's entry in them until `node tools/fold-changes.mjs` folds it in at a milestone, so any instruction to update them is met by the change file. Pushing, merging and opening PRs need no further approval from the owner (owner, 2026-12-11), once typecheck, lint and tests pass. Never force-push or rewrite history that is already pushed.
14. Check licences before adding dependencies or bundling fonts; record them in `docs/FONT_LICENSES.md` / `THIRD_PARTY_LICENSES`.

## Legacy implemented geometry defaults (historical; migrate to the current standard above for new manufacturing work)

| Item | Default |
|---|---|
| Imported design longest dimension | 65 mm (transparent margins ignored, aspect preserved) |
| Debossing: backing / raised height / total | 4.0 / 3.0 / 7.0 mm |
| Raised detail draft | 5° per side since 1.1.4 (owner, 2026-12-10; was 3°), inward toward top |
| Min raised top width | 0.5 mm since 1.1.4 (owner, 2026-12-10; was 1.0), overridable; wall foot ≈ 1.025 mm for 0.5 mm top, 3 mm, 5° (0.814 at 3°; 1.314 for a 1 mm top at 3°) |
| Root fillet | on, auto radius, configurable |
| Embossing: backing / engraving depth / draft | 6.5 / 3.0 mm / 3° per side |
| Embossing remaining thickness under recess | nominal 1.5 mm with the 2.0 mm V3 socket (1.9 with the 1.0 recess); validate actual |
| Handle socket (V3, owner's design 2026-12-10) | on, 15.0 × 15.0 × 2.0 mm, straight 0.7 then 40° chamfer, Ø2.24→2.0 locating pin, intelligent placement (not bbox centre) |
| Handle (V3 fin) | base 14.8 × 14.8 × 1.9, 40° chamfered mounting face, pin hole; fin 3.0→4.5 × 15 high; printed on its side. 1.0 knob still available |
| Cutter clearance | 1.0 mm per side |
| Cutter height / base wall / edge | 20.0 / 3.0 / 1.0 mm |
| Cutter lip | 4.0 mm outward, 3.0 mm axial; taper outside only; inner wall vertical |
| Text capital height | 10.0 mm physical; default font Bút Lụa (after licence verification) |
| Critical dimension tolerance | ±0.01 mm in exported geometry |
| Default export strategy | Intelligent Cookie Cutter |

## Legacy priority printer configs (see current standard above for new projects)
Bambu Lab A1 with 0.2 mm nozzle; Bambu Lab X2D with 0.2 mm main + 0.4 mm auxiliary. Mixed nozzle diameters in one print are **not** supported by Bambu Studio 02.09 (verify again before relying on it). Bambu Studio 02.09.02.65 is installed on the dev machine at `C:\Program Files\Bambu Studio` for real load/slice validation.

## Workflow
- Install: `npm install`. Dev: `npm run dev`. Tests: `npm test` (unit + geometry), `npm run test:e2e` (Playwright), `npm run validate` (independent Python checks on exported files). Typecheck: `npm run typecheck`. Lint: `npm run lint`.
- Phase gate (docs/ROADMAP.md): implement → automated tests → independent validation → measured performance → docs updated → limitations documented → commit.
- Separate implementation from review. Self-review is not independent verification; say which it was.

## Definition of done (every phase)
Mandatory functionality implemented · automated tests pass · geometry validation passes where applicable · performance measured · no known critical defects · app builds and runs · no regressions · docs updated · limitations documented.

## Charm P1 workflow

Consult docs/CHARM_TRACE.md for implemented scope. Schema 10 introduced part tags. Check packages/document/src/project.ts for the current version. Keep legacy saved geometry stable and preserve geometry-only export until native gates pass.
