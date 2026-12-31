# Known issues, drift and lessons


## Jumpsuit status (2026-12-14, evening)

- Import blocker fixed (CX-10, PR #26): thickening keeps all 24 holes; the set adds and builds.
- 31 jumpsuit details stay below 0.5 mm after thickening (warning). An opt-in "Leave them out" now removes them (11.23 mm², opens 13 rings); the default keeps them.
- Speed (2026-12-15, `claude/edit-speed`): piece-height edit 0.66-0.73 s in Chrome, a move near the large line-art region 1.3-1.6 s (its draft runs four margin rounds); stamp STL 2.5-3.2 s; 105 MB kernel memory. Import (trace + thicken) is still ~12 s in Chrome (directive: vectorization < 3 s).
- "Make lines" converts 21 of 25 thickened regions (CX-09 r2); the rest stay shapes. About 59 % of the inner line art's area stays filled patches.
- Picking points on the design map is pixel-precise (~0.15 mm at panel size): no zoom or numeric entry for cut points yet.
- Overlapping pieces of different heights are refused (by design); the error now gives the location.

## Open defects and gaps (2026-12-14)

- **3D generator, before anything is rented (2026-12-29)** — these hold and stay: every rental has a record of its own on the PC before its Pod is created (`tools/image-to-3d.mjs rent`); one yes is one rental, ever: the number of the request (`--approval`) is used up under a lock before the record is written; only the run that a computer was rented for (`--for`) uses, limits and removes it; a run that goes on gets only what is left of the amount, and a computer that is gone since nobody knows when counts at its most (`forget --ran yes|no` leaves the run a word of it; without one it counts too); "removed" is said only after RunPod said yes, and until then the app goes on trying (the Pod itself for 5 minutes, then it exits); one that comes after a stop is removed at once; a window reads what another one has stored before it works on a run. Not proven on a real Pod yet: the disk without a volume, `terminateOnExit`, the key's fingerprint in `start.sh`, `/remove` through `runpodctl`, `CHARM_READY_BY` (how long the weights take), the 45 seconds that a finished model is held at the limit (`HOLD`). Watch these in the first real run.
- **Free what touches (2026-12-27)** — the tool in Prepare works, but its engine (`packages/mesh/src/smallGaps.ts`) still refuses a few plain bars depending on tiny differences in where the joint is marked (2 of 21 tried, after the 14 review points were fixed). With the finished engine (#325) one painted figure keeps a small step on the inner edge of an arm and ragged darker patches where the hands lay. Not printed. [V]
- **Flaky browser test (2026-12-21)** — `apps/web/e2e/advanced.spec.ts:117` (sketch editor showed "4 degrees of freedom left", 2 expected) failed once in CI run 50842783381 on PR #180, which touches no app code, and passed on re-run. [V]
- **OCCT chamfer at mixed corners (2026-12-21)** — `BRepFilletAPI_MakeChamfer` gives an invalid solid when an inside and an outside chamfered edge meet at one corner (a T of two boxes); `overhangEdges` leaves the outside edge out there, and every overhang chamfer is checked with `BRepCheck_Analyzer`. [V, PR #179 CI]
- **Two `PrintCheck` names (2026-12-21)** — `packages/mesh` (W-62a print check) and `apps/web/src/printing/printing.ts` both export one; import the mesh one under an alias. [V]
- **Main CI red** — PNG imports intermittently never show `import-summary` on the CI runner (main run 49214816706 at :122; PR #17 run 49332700995 at :79). Likely cause [P, CX-01]: `choose()` in ImportArtwork.tsx returns before the worker client exists, so the file is never loaded. Fix in progress under CX-01.
- **Codex dispatch blocked (2026-12-14)** — every Codex command on both accounts fails with `CreateProcessWithLogonW failed: 1909` (Windows account locked out). The `[windows] sandbox = "elevated"` mode runs commands as machine-wide local users (CodexSandboxOffline/Online) whose credentials are stored per CODEX_HOME. Probable cause [?]: the second account's home had no sandbox-setup marker, so each dispatch re-ran setup, which reset the users' passwords. That left the first home's stored credentials stale, and failed logons tripped the lockout policy (10 attempts in 10 min). Fits the timeline: CX-01 worked until about 08:50, when account 2 first ran setup. CX-01 revision 1 and CX-03's second dispatch changed nothing. **Do not dispatch** until the owner decides how both homes share one sandbox setup.
- Unsaved-work protection on Open/reload incomplete — issue #5, PR #6 (CX-03).
- Validation uses a hard-coded Bambu Studio path — issue #3, PR #4.
- Not done: Handle V5.1 historical integration, integrated DuoLock mounts, native three-plate process schedules (CHARM_TRACE).
- Firefox untested (Playwright Firefox cannot launch on the dev machine; do not work around it). WebKit lacks OffscreenCanvas in workers.
- X2D mixed 0.2/0.4 nozzle not supported by Bambu Studio 02.09; recheck each release. Stamps go through the owner's two-nozzle slicer instead: `packages/bambu3mf/src/fineStamps.ts` writes its input (2026-12-15).
- REQUIREMENTS P8 limitations: user variables and edge picking not implemented.

## Documentation drift (fix in a docs pass; do not trust these sections)

- GEOMETRY_SPECIFICATIONS, ARCHITECTURE, REQUIREMENTS, README never mention V7; GEOMETRY_SPECIFICATIONS still calls V3 the default socket.
- CHARM_TRACE "R23.5 implementation status" says stamps/handles keep R23.3-P1 — superseded by V6.0→V7 sections above it.
- TASK_QUEUE header says "no new engineering assignments" but CX-01..04 are assigned below it.
- ROADMAP risk register is from 2026-12-09 (e.g. "no FreeCAD") and is stale.

## Gotchas (cost real time before)

- **E2E port 5173** is fixed with `reuseExistingServer`: a stale vite (or another worktree's) silently serves old code. Kill the vite child by PID; only one worktree runs e2e at a time.
- `codex exec` needs `-c approval_policy="never"` or it silently declines every edit (CX-03's first run changed nothing). The Codex sandbox cannot write a linked worktree's `.git`, so the lead does all Git work (dispatch.ps1 handles both).
- In-app browser pane throttles timers/rAF when hidden: never take perf numbers there; use `PERF=1 npx playwright test perf --headed`. It answers `confirm()` with Cancel.
- Vitest hides console output here: write probe output to a file. Run long suites with a timeout so hangs show.
- OCCT WASM: free every wrapper or meshing later crashes ("memory access out of bounds"); points < 1e-4 mm apart break meshing; build many planar faces as one shell (sewing ~15× slower).
- replicad: `pointOnSurface(u,v)` takes normalised UV but `uvCoordinates` returns raw; `EdgeFinder.inBox` keeps touching edges (use inPlane); `Shape.draft` fails on full cylinders; `shell(+t)` thickens inward.
- `clip.offset()` must not simplify its input by arc tolerance (hung OCCT on the teddy set). Keep artwork vertices exact when thickening.
- Text worker must handshake ready (HarfBuzz top-level await drops early messages).
- Bambu CLI: `--slice 0 --outputdir <dir> <abs.3mf>` writes result.json only; needs project_settings.config with filament_colour; 2+ filaments on a plate need identical layer heights (error -51); write wipe_tower_x/y per plate; GUI logs are encrypted.
- Python text-mode writes on Windows produce CRLF; write with `newline=''`.

## Failed or rejected approaches

- **Rounding the scale of a picture so that its lines can always be kept for the next size** (29 December 2026): moved lines of the jumpsuit by up to 0.09 mm, because the drawing can go either way at some places. `sizeRaster` keeps them for the exact scale only.

- Mesh-only modeling (cannot meet exact/STEP requirements). Manifold (not needed).
- Sewing faces for large faceted solids (too slow) → shared-edge shell.
- Simplifying the whole thickened outline each step (broke a drafted teddy solid).
- Raising Playwright timeouts without measuring (CX-01 is told not to).
- V6 spring/dimple/cone seat studies → V6.0/V6.1 → V7 wedge; do not revive springs without new justification.
- Readable-face onesie withdrawn in R23.5 (impression reverses).
- `text.spec.ts` “a Bút Lụa text stamp” fails now and then on GitHub (PR 124 and 125, 2026-12-17): the last click on Apply does nothing, the dialog stays open with the button ready and no error. Passes when run again and locally, also 12 of 12 with the browser slowed six times. Cause not found. [V]

- **Intermittent CI: `text.spec.ts` "a Bút Lụa text stamp"** (2026-12-19, PR 145 run): "The edit never reached the document" with the text dialog open and Apply enabled, so a click on Apply was lost. Not reproduced locally. Again on 2026-12-22 (PR 196 run 51155341791): it is the last of the Apply clicks, after the text of a stamp is changed to "Bé" (`text.spec.ts:131`). `MainButton` keeps a click made too early, so the click seems never to have reached the button; the page moving between press and release (the cookie outline comes in later) is a guess, not shown. [P]
