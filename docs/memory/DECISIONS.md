# Decisions

Newest first. Tags: [O] owner · [L] lead within owner scope · [P] proposed · [S] superseded. Full rationale for older product decisions: [PROJECT_VISION §Decisions](../handover/PROJECT_VISION.md), [ARCHITECTURE §2](../ARCHITECTURE.md).

## Roles and process

- **2026-12-15 [O]** One lead session runs all Charm Studio work; the owner talks only to it. The lead may start worker sessions for independent roadmap items (own worktree and branch, named files, acceptance criteria), reviews and merges their work, and archives them when done. Two sessions never edit the same files at once. Source: owner, after the redesign and cookie sessions overlapped in the 2D view.
- **2026-12-15 [O]** Work through the roadmap continuously without waiting for the owner; decide process questions (merge order, reviews, delegation) as lead and report results. Never end a turn asking which option.
- **2026-12-15 [O]** Photo to cutter always goes through the ChatGPT image model (via Codex), never a hand-drawn redraw. Goal: the conversion is right first time, with no back-and-forth asking AI to fix the image (redraw, automatic check against the photo, redraw with fixes).
- **2026-12-15 [O]** AI features use MCP (Claude Code, Codex) only: no API keys.
- **2026-12-15 [O]** Speed targets: picture import under 15 s; a text stamp or library shape visible in 3D under 10 s.
- **2026-12-15 [O]** Anything carried snaps to any surface the person chooses, no default face (W-17). Artwork on a stamp's artwork face joins the stamp picture; on any other surface it is a separate raised shape. The stamp's own artwork rules are unchanged.
- **2026-12-15 [O]** Test in Chrome first. Use the jumpsuit and goat fixtures (`fixtures/artwork`) for image tests, never the teddy bear: its files were deleted and every test and tool moved to the goat (owner repeated the request 2026-12-15). SVG tests use `goat.svg`.
- **2026-12-15 [L]** When both Codex accounts are out of usage, the lead implements the queued tasks itself.
- **2026-12-14 [O]** Cookie cutter production readiness is the primary focus (text, image, shape modes into one editable model; per-object heights; partial path deletion; standards-aware AI on the same commands; measured accuracy and performance). Plan and audit: [COOKIE_PRODUCTION_PLAN](../management/COOKIE_PRODUCTION_PLAN.md).
- **2026-12-14 [O]** Charm Studio is for the owner's personal use only; no commercialisation. Source: owner, Layerling study discussion.
- **2026-12-14 [O]** Charm Studio is licensed **AGPL-3.0-only** (`LICENSE`, package metadata, README). Settles the bundled Bambu preset question and allows attributed reuse of AGPL code such as Layerling (keep upstream notices, mark changes, record origin in `THIRD_PARTY_LICENSES`). Why: public repo, personal use, compatible with every current dependency.
- **2026-12-14 [O]** Claude is project lead (planning, architecture, standards, prioritization, delegation, review, releases, memory). Codex implements assigned or owner-authorized tasks and returns a structured completion report. Owner keeps final authority on vision, major architecture, standards, distribution, destructive actions. Source: AGENTS.md, CLAUDE.md, LEAD-01.
- **2026-12-14 [O]** Team routine (TEAM-01, `bf9a326`): hub and spoke through Claude, two Codex accounts, one task = one worktree = one branch, Codex cannot write `.git` (Claude commits/pushes), per-worktree dev ports, machine locks for preview 4173 and Bambu CLI, only Claude edits TASK_QUEUE, Claude's process changes get a Codex read-only cross-review. Source: AGENT_COLLABORATION §Team routine.
- **2026-12-14 [L]** Repository memory lives in `docs/memory/`; native Claude memory holds only machine-specific and private facts. Codex completion reports add a "Recommended memory updates" line.
- **2026-12-14 [L]** CX-01..04 issued (base `7cb53b3`); no printing, merging to main or standard changes under them. PR #9 held for an owner decision.
- **2026-12-11 [O]** No approval needed to fix, commit, push, merge or open PRs once typecheck, lint and tests pass (AGENTS.md rule 13). Never force-push or rewrite pushed history. Release, printing and standard changes still need their gates.
- **2026-12-10 [O]** Keep working through queued work without stopping; pause only for issues that need the owner. Report only real, measured results.
- **2026-12-09 [O]** Delegate to Codex where it helps (implementation or independent review). Self-review must be labelled as such.

## Manufacturing standard

- **2026-12-14 [O]** Handle **V7 WedgeLock** (Ø15 × 2.5 recess, quarter-turn wedge, no springs/boss) is default for new sets; V6.1 placement rules carry over (balance point, horizontal lock, vertical optional). V6.0/V6.1 saved sets keep and rebuild their revision; revisions never interchange. Why: simpler install, no springs, keeps balance. Source: [V7/STANDARD](../../reference/charm-cookie-cutter/V7/STANDARD.md).
- **2026-12-12 [O]** R23.5 + P1 gates are the shared standard for Claude and Codex ([CURRENT_STANDARD](../../reference/charm-cookie-cutter/CURRENT_STANDARD.md)). 17 mm cutter, 0.50 edge, 100 % infill on every part, DuoLock Ø4.15 parking through-holes. A standard change ships with program, migration and tests in the same PR.
- **2026-12-12 [O]** Unverified exports stay geometry-only; never claim a 3MF is verified or a fit qualified without slicing/physical evidence.
- [S] V6.1 (2026-12-13), V6.0 (2026-12-13), V5.1, V3 socket/fin (2026-12-10), 1.0 knob: superseded for new sets; V3 dims remain documented in AGENTS.md legacy table and GEOMETRY_SPECIFICATIONS.
- [S] Legacy cutter 20 mm / 1.0 edge, sparse-infill trials: historical only.
- **2026-12-10 [O]** Deboss draft 5°/side (was 3°); min raised top width 0.5 mm (was 1.0).

- [L] 2026-12-14 Artwork pieces editing UI: a 2D design map (click, Shift adds) plus numeric centre/size/rotate fields for the selection, inside the stamp inspector; added shapes, text and pictures become pieces at the selection's centre with starting sizes from `studioDefaults.addPiece*` (placement only, not manufacturing values). Pure operations live in `apps/web/src/state/designOps.ts`.
- [L] 2026-12-14 A WebAssembly fault inside OCCT is never cached as a part's error: the worker crashes on purpose and the client restarts the kernel and rebuilds from the document (`packages/kernel/src/occt/fault.ts`).

## Architecture and stack

- **2026-12-14 [O]** Workspace redesign directive: modern compact shell, light/dark themes, a real 2D artwork editor, synchronised 2D/3D split view, face-aware drag and drop, per-piece properties; no engine or framework migration for looks; cookie workflow must not regress or wait. Claude may make reasonable UI/UX and technical decisions without asking. Record: [WORKSPACE_REDESIGN](../management/WORKSPACE_REDESIGN.md).
- **2026-12-14 [O]** The redesign must be a complete overhaul with a seamless flow, not only new editing tools: roadmap gains W-13 (one cookie-cutter workspace from input to export, no modal dialogs), W-14 (inspector, tool rail, right-click menu) and W-15 (visual system on every screen). W-13 starts after W-05, ahead of W-06 to W-12.
- **2026-12-14 [L]** One document, one history, one piece selection (`state/workspace.ts` `pieceSel`), one artwork⇄world mapping (`state/artworkFrame.ts`); all artwork edits go through `state/artwork.ts` → `state/design.ts editDesign` → `commands.setStampDesign`. The 2D view shows artwork as the cookie reads; any artwork drop on a stamp targets the working face (stacking is a taller piece, never placement). View preferences are browser state, not project state. Colours only through tokens in `workspace.css`.

- **2026-12-09 [O]** React + TS + Vite npm-workspace monorepo; OCCT WASM via replicad behind own kernel interface, in a worker; Clipper2 for 2D offsets; Three.js WebGL2 + three-mesh-bvh; IndexedDB; Vitest + Playwright (system Edge). Manifold dropped. Why: exact B-rep + STEP needs OCCT; mesh-only cannot meet spec.
- **2026-12-10 [L]** Progressive accumulation (shadows + AO) instead of full path tracing (REQUIREMENTS I-31).
- **2026-12-13 [O]** Rename to Charm Studio; browser storage keeps legacy `web-cad` names on purpose for continuity.
- Text thickening is opt-in (it blobs script fonts). Bút Lụa font bundled under OFL after licence check.

- 2026-12-14: V7 coupon receivers keep the CX-02 slice; the nominal 2.50 mm recess floor prints at about 2.48 mm (nearest layer). Accept it and measure the printed floor depth with the fit results; no height-schedule change (PR #19).

- 2026-12-14: V7 supplement coupon check now reads as two jobs (PETG handle upright on the A1; three PLA receivers on one X2D plate, mouths down). Wording only (PR #19, f7b4b17).

## Pending owner decisions

- General-purpose CAD strategy from the Layerling study ([report](../research/LAYERLING_INVESTIGATION.md), 2026-12-14 [P]): engine option B (OCCT stays the truth), Manifold re-admitted only as validator, CX-L1..L5 queue (tabled by owner 2026-12-14 in favour of the Detail level view, PR #20). Licence settled: AGPL-3.0-only (see Roles and process).

- PR #9: now framed as "adopt the relief model as the unified editor foundation, ported to schema 14 + V7" — options and recommendation in [COOKIE_PRODUCTION_PLAN](../management/COOKIE_PRODUCTION_PLAN.md). Blocks cookie P1.
- Public deployment: not planned (owner is the only user, 2026-12-14). Bambu preset redistribution is settled by AGPL-3.0-only.
- Embossing 6.5 mm backing leaves 1.5 mm under a 2.0 recess (open since 2026-12-10).
- 2026-12-15 (owner): top priority is UI/UX and the cookie cutter generator until the owner makes real cutters with the app; other ideas wait. Steps C1 to C4 in docs/management/WORKSPACE_REDESIGN.md, section 5.
- 2026-12-15 (owner): approved printing the V7 fit test (three PLA receivers on the X2D, one PETG handle on the A1, the CX-02 files). This covers the fit test only; real sets stay on hold until the result is in.
- 2026-12-15 (owner): X2D has 0.4 mm on both nozzles now (used for the V7 fit test); production prints raised details with 0.2 mm, as in R23.5 section 4. App gap tracked as C2b in WORKSPACE_REDESIGN section 5.
- 2026-12-15 (owner): the V7 fit test may be printed completely on the A1 Combo. Lead: the result counts for the fit; one X2D check follows with the first stamp.
- 2026-12-15 (owner): a phone version of the Cookie Cutter tab goes on the roadmap (W-27), after the owner makes real cutters.
- 2026-12-15 (lead): comparison with other programs reviewed and accepted ([FEATURE_COMPARISON](../research/FEATURE_COMPARISON.md)). W-28 to W-39 are on the roadmap; W-28, W-29 and W-30 come before the first real set, the rest after it. Skull, spider web and witch hat removed from the library list (owner: cute, never spooky).
- 2026-12-16 (owner, test result): the plain handle in test disc 5 gave the best hold, but it still comes off easily after repeated use. Lead: the click handle with slits is not taken further; no standard change from this test.
- 2026-12-16 (owner): "Yes by default it will be glued". Lead: V7.1 takes the number 3 fit (tab underside −1.12), glued, with one handle for each stamp. Saved V7 sets keep their parts. No more removable joint studies unless the owner asks.
- 2026-12-16 (owner): "by default, a design should not come with a handle, but there should be a toggle to turn on or off the recess hole for the handle as it is a lot more efficient to print a plate with just handle"; and a second handle, flat underneath, "the same height when glued", for a thinner backing. Lead: the hole and the handle are two switches (`setPartDefaults`), the flat handle is V7.1F, and Create, Handles makes a plate of either kind.
- 2026-12-16 (owner): the handle is a lot stronger at 100% infill. Already the standard (CURRENT_STANDARD, every part); the save page now says it, because shapes-only files carry no settings.
- 2026-12-16 (owner): a tab for handles, with any mix of designs, sizes and numbers on a plate, or as many as fit; the handle and its hole go "up and down by 1mm increment" together; the stamp's properties choose hole, design (with a picture) and size. Lead: 12 to 30 mm, only the 15 mm size is print-tested and the app says so.
- 2026-12-16 (owner): "for now, I will likely be printing all the cookie cutter parts in bambulab PLA tough+". Handles that go into the hole: high quality with the 0.4 nozzle up to the back of the stamp, then normal. Lead: 0.08 mm to 2.12 mm, then 0.20 mm.
- 2026-12-16 (owner): the lock mechanism gets its own switch on the stamp. Off: the cutter loses its two holes, unless a second switch keeps them. Lock parts are printed apart, from a sub-tab beside the handles, in one size only. Lead: off in a new set until one lock has been printed and works.
- 2026-12-16 (owner): splitting objects for printing is a tab of its own, after the cookie cutter phase (W-25). The owner runs the research in a separate session; do not repeat it.
- 2026-12-16 (owner): Charm Studio opens common 3D files (3MF, STL, GLB and others) "including color profiles, and printer settings, as ultimately, charm studio is designed to be an all in one place 3d model editing and printing to support my usecases" (W-26). Lead: after the cookie cutter phase, as the owner set earlier; shapes first, then STEP, colours, print settings, and saving back with nothing lost.
- 2026-12-16 (owner): a full review of the lock, open to replacing it: "The best solution may be one that eliminates most of the existing locking mechanism entirely." Lead: the study's answer, three springs in the cutter's rim and no loose parts, goes into the app only after the owner's test plate works. The present lock stays an option, off by default.
- 2026-12-16 (lead, on the splitting research): build after C4, as the owner set; the useful core first (open, straight cut, pegs, parts by colour), the rest of SnapSplit3D's abilities after it; the curved-cut test comes before any build. "The stored mesh is the truth" for imported models is recommended and goes to the owner when the work starts, with the peg test print.
- 2026-12-16 (owner, "Start the engine"): splitting work runs beside the cookie cutter from now on: the engine (`packages/mesh`) first, its screens and saved data after the first real cookie set. Lead: one splitting task at a time, nothing in `apps/web`, `document` or `render` until then. Manifold 4.0.0 is back as a dependency, for imported meshes only; parts made in Charm stay exact OCCT solids.
- 2026-12-16 (owner): several designs open in one window for printing, with only the stamps in view; "when exporting, program should generate 2 separate 3mf files", stamps and cutters; the cookie preview pops up on hover instead of staying in the view. Lead: one new design is made and the chosen ones do not change; the layout is part of the design (`printing.apart`), so it also works for names and sizes; the hover preview can be chosen for every design in Settings.
- 2026-12-16 (owner): "under each work space, you can have multiple tabs up top, similar to photoshop or browser tabs. Under each tab, the object panel should be on the right side, which leaves the left side for tools", and a seamless flow from an object to its properties. Lead: three workspaces; Handles and Sketch become places inside them; list above, properties below in one column; New and Open always use a tab of their own. The 3D Splitter gets one tool now, an exact straight cut of parts made here, so the workspace is not empty; everything else of splitting stays after C4, as the owner set.
- 2026-12-16 (owner): changing the raised picture must work inside Cookie Cutter, without going to the 3D Editor. Lead: a Cut tool that works on any piece, an Eraser, Group and Merge in the 2D picture view; touching pieces of different depths get a gap of 0.08 mm, not printed yet.
- 2026-12-16 (owner): W-23 gets two lists, all brands (to look at a colour before buying) and the owner's own stock, which the owner will provide; finishes such as matte, basic and silk must show; "i only need to have accurate color representation when I render photorealistic image".
