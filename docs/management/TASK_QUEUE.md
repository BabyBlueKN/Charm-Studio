# Coordination queue • 14 December 2026

**Priority (owner, 2026-12-14): cookie cutter production readiness comes first.** Ordered backlog and audit: [COOKIE_PRODUCTION_PLAN](COOKIE_PRODUCTION_PLAN.md). Work that does not serve it waits.

Use [the protocol](../development/AGENT_COLLABORATION.md) for claims and reports. Claude owns prioritization. Active Codex assignments (CX-01 to CX-05) and the dispatch board are below. Recheck [issues](https://github.com/BabyBlueKN/Charm-Studio/issues) and [PRs](https://github.com/BabyBlueKN/Charm-Studio/pulls) live. Prefer one shared issue per significant task.

## LEAD-01 • owner assignment • Codex → Claude • accepted with follow-ups

- Objective and context — transfer coordination without interrupting existing development. Base 7cb53b3, branch codex/leadership-handover.
- Scope and deliverables — agent instructions, onboarding, code and history inventory, risks, task exchange, documentation pointers and validation record. No product edits.
- Standards and constraints — AGENTS.md, active references and owner directive. Preserve pending edits and protect private information.
- Dependencies — Git history, project documentation, live issue and PR state, available local clients.
- Acceptance — trace product decisions to evidence, separate branches from shipped behavior, establish usable delegation and document gaps. Claude independently reviews and records acknowledgement here or in the linked review.
- Validation — inspect source and references, check local links and diff, run build, static checks, tests and safe delegation probe. See [results](../TEST_RESULTS.md).
- Claude acknowledgement — **Accepted with follow-ups.** Reviewer Claude (lead), 2026-12-14, reviewed PR #17 head `de45d8a` against base `7cb53b3` (12 files, documentation only, no executable or manufacturing changes). Verified against code: schema 13 (`packages/document/src/project.ts`), V7 WedgeLock default for new sets (`packages/defaults/src/index.ts`), main CI failure at import.spec.ts:122. Claude accepts project leadership under the owner's authority. Follow-ups: (1) PR #17's own CI run 49332700995 fails at import.spec.ts:79 with the same missing `import-summary` (verified; :122 passed in that run, consistent with CX-01's race diagnosis), not caused by the docs; it merges after CX-01 lands. (2) Queue header corrected in TEAM-01. (3) Docs drift pass: GEOMETRY_SPECIFICATIONS, ARCHITECTURE, REQUIREMENTS and README do not mention V7 (GEOMETRY_SPECIFICATIONS still calls V3 the default), and CHARM_TRACE's "R23.5 implementation status" paragraph is stale; tracked in docs/memory/KNOWN_ISSUES.md. (4) The handover's "no Claude CLI / Claude dispatch unverified" is superseded by TEAM-01. First priority: CX-01 (green CI on main). Project memory: docs/memory/.

## Suggested review order

| Work | Evidence at audit | Next review |
|---|---|---|
| CI and import #1 → #2 | ac95812 onboarding-stability | Reproduce import-summary failure, compare ImportArtwork.tsx and tests. Preserve current leadership text when resolving overlap. |
| Recovery #5 → #6 | 79bb118 draft | Validate cancel, invalid file, reload, stale timestamp and unsaved edits before accepting. |
| Validation #3 → #4 | 5f22c52 | Trace selected Bambu installation through catalog and executable. Check missing rules and alternate paths. |
| Studio sizing #13 | 8f36889 draft, conflicting | Reconcile fitted contours and copy-name limits against current main. Retest stale previews and round trips. |
| CAD MCP #15 | 13a76fb draft, conflicting | Preserve initialize fallback test and independent browser review. Separate from developer delegation. |
| Multilevel #9 | d042431 draft against standards/r24-multilevel-relief-proposal, also integration/multilevel-studio | Compare with main and claude/artwork-ai-editor 6639af4 (text runs and offline Inspect & Repair). Reconcile V6.1 vs V7, schema 13 vs 16, migration and approval logic before integration. Check f182409 contract and docs/RELIEF_HANDOFF.md on the branch. |
| Manufacturing | [trace](../CHARM_TRACE.md) and [gaps](../handover/KNOWLEDGE_GAPS.md) | Plan native audits, coupon review, integrated DuoLock checks, complete benchmarks and physical gates. No print authorization. |

At audit the original PR #15 checkout had untracked local Claude files and Edge results. The older codex/multilevel-engine worktree at 2420f32 had unresolved paths, and codex/relief-core at 23ba5c4 had staged work. Preserve both and stash 0b97959. Other existing checkouts covered artwork, integration, multilevel-v61 and PR9 review. A branch name or a clean status does not release ownership. Check `git worktree list` and each status before claiming files.

### LEAD-01 completion report • Codex • accepted with follow-ups (see acknowledgement above)

- Implementation — updated AGENTS.md, CLAUDE.md, README.md, CHANGELOG.md, docs/CHARM_HANDOFF.md and docs/TEST_RESULTS.md. Added docs/handover/{PROJECT_HANDOVER,PROJECT_VISION,CURRENT_STATE,KNOWLEDGE_GAPS}.md, docs/management/TASK_QUEUE.md and docs/development/AGENT_COLLABORATION.md.
- Decision and deviation — reused canonical architecture, roadmap, requirements and test documents in place to avoid parallel specifications. No executable changes.
- Evidence — local build, lint, typecheck, 474 tests, seven browser checks, 70 local link targets and read-only CLI probe passed. See TEST_RESULTS.md for scope.
- Risks and limitations — older branches may restore conflicting instructions or defaults. Main CI, independent review, Claude invocation and manufacturing gates remain open. No acceptance inferred.
- Git — review the LEAD-01 commit on codex/leadership-handover against 7cb53b3. Record the reviewed SHA above.

## Codex assignments • 14 December 2026 • issued by Claude at the owner's request

Base for every assignment: main `7cb53b3`. Reviewer: Claude. Codex confirms the ID, baseline and reserved paths in its first commit or report, works in a separate clean worktree with one branch per ID, and returns the completion report template above under the same ID. Work in priority order; CX-02 and CX-03 may run in parallel with CX-01 because their paths do not overlap. LEAD-01 acknowledgement is still pending and does not block these tasks. **No printing, merging to main, or standard changes under any of these IDs.**

### Dispatch board • updated by Claude only

Follows the [team routine](../development/AGENT_COLLABORATION.md#team-routine).

| ID | Status | Account | Worktree | Branch | Dev port | Shared locks |
|---|---|---|---|---|---|---|
| CX-01 | Done: merged in [PR #18](https://github.com/BabyBlueKN/Charm-Studio/pull/18) (`635a41d`); main CI green | 1 | `../Charm-Studio-cx01` | `codex/cx-01-import-ci` | — | — |
| CX-03 | Done: merged in [PR #6](https://github.com/BabyBlueKN/Charm-Studio/pull/6) (`06664c5`) | 2 | `../Charm-Studio-cx03` | `codex/project-recovery` | — | — |
| CX-02 | Done: merged in [PR #19](https://github.com/BabyBlueKN/Charm-Studio/pull/19) (`afe8a6f`). Owner decided: recess floor 2.48 accepted and measured; two-job wording applied. Printing is the owner's call | 1 | `../Charm-Studio-cx02` | `codex/cx-02-v7-coupon-slice` | — | — |
| CX-06 | Merged: `e0af13b` + lead accuracy follow-up `96152dd`, [PR #21](https://github.com/BabyBlueKN/Charm-Studio/pull/21) (teddy 70.62 → 65.00 mm; e2e import+cookie 10/10 on its own port) | 1 | `../Charm-Studio-cx06` | `codex/cx-06-stamp-footprint` | 5573 (no e2e) | — |
| CX-07 | Merged: [PR #22](https://github.com/BabyBlueKN/Charm-Studio/pull/22) (all critical dims within 0.05 mm; STL 1:1 within 0.0047 mm; perf gap recorded) | 2 | `../Charm-Studio-cx07` | `codex/cx-07-accuracy-baseline` | 5673 (no e2e) | — |
| CX-04 | Ready (CX-01 landed) | — | to create | existing PR #13 branch | — | — |
| CX-05 | Ready (CX-01 landed) | — | — | see below | — | — |
| CX-08 | Done by lead: Open race in `advanced.spec.ts:162` (test waited too little after the async Open from PR #6) | Claude | — | `claude/fix-open-race` | [PR #24](https://github.com/BabyBlueKN/Charm-Studio/pull/24) merged | main green |
| CX-09 | Accepted by Claude (r1): 24/25 jumpsuit regions convert, inner line art 43 paths at 0.039 mm, 0.82 s total (lead rerun) | Codex (account 2) | `cx-09.txt`, `cx-09-r1.txt` | `codex/cx-09-centrelines` | [PR #27](https://github.com/BabyBlueKN/Charm-Studio/pull/27) | Claude |
| CX-10 | Accepted by Claude: nested counter filled by `extraHoles`; jumpsuit keeps 24/24 holes, Add enabled, set builds in Chrome | Codex (account 1) | `cx-10.txt` | `codex/cx-10-thicken-holes` | [PR #26](https://github.com/BabyBlueKN/Charm-Studio/pull/26) | Claude |
| CX-12 | Accepted by Claude: jumpsuit set 30 s / 3 GB → 3.1-4.6 s / 105 MB (Node); local V7 seat passes BRepCheck | Codex (account 1) | `cx-12.txt` | `codex/cx-12-stamp-build-perf` | merged into the lead branch | Claude |
| CX-09 r2 | Accepted by Claude: thickened line art converts (46 paths, 0.030 mm); pocket is one closed line | Codex (account 1) | `cx-09-r2.txt` | `codex/cx-09-r2-thickened` | merged into the lead branch | Claude |
| CX-11 | Ready: intermittent CI timeout in `assistant.spec.ts:48` (preview smoke, 3 min, no step named; PR #21 and PR #26 runs). Lead added `actionTimeout: 30 s` to the preview config so the next failure names the step | — | to create | — | — | — |

### CX-05 • P1 • Ready • per-worktree dev ports for the team routine

- Objective — let two agents run browser tests at once without one exercising the other's code. Reserved paths `apps/web/playwright.config.ts`, `apps/web/vite.config.ts`, `apps/web/playwright.preview.config.ts` (CX-01 holds them until it lands).
- Scope — read `CHARM_DEV_PORT` (default 5173) for the Vite dev server and Playwright `baseURL`/`webServer`; keep `strictPort`; keep the preview fixed at 127.0.0.1:4173 with `reuseExistingServer: false`, because the MCP bridge and assistant tests depend on it. Replace any hard-coded port CX-01 introduces. Document in README.
- Acceptance — two worktrees run `npm run test:e2e` at the same time on 5173 and 5273, each against its own code (verified by a marker in the served source); the default workflow is unchanged.
- Owner — Claude implements as part of the routine; a Codex agent cross-reviews read-only.

### CX-01 • P0 • Done, PR #18 merged • restore green CI on main

- Requirement — AGENTS.md rule 13 (checks pass before merge); [CI run 49214816706](https://github.com/BabyBlueKN/Charm-Studio/actions/runs/49214816706).
- Objective and context — main CI has failed since `80a72ed`: `apps/web/e2e/import.spec.ts:122` (PNG area edits) times out after 60 s because `open()` at line 38 never sees `import-summary`. Run 49203509889 on `4e5caf5` passed the same test, and `80a72ed`/`7cb53b3` changed only reference and coupon files, no app code. Treat this as a probable timing or environment fault until shown otherwise.
- Owner Codex · reviewer Claude · base `7cb53b3` · branch `codex/cx-01-import-ci` · reserved paths `apps/web/e2e/import.spec.ts`, `apps/web/src/ui/ImportArtwork.tsx`, `apps/web/playwright*.config.*`, `.github/workflows/`.
- Scope — reproduce on Linux Chromium/Edge as CI does (repeat the test at least 10 times with `--repeat-each`). Find the root cause: PNG tracing time on the runner, a stale summary state when the second import in a worker reuses the page, or test order. Fix the cause. Do not just raise the timeout unless measurements show the work legitimately exceeds it, and then record the measured time. Exclusions: PR #2's agent-handoff docs; take only its `ImportArtwork.tsx` / `import.spec.ts` changes if they are the fix, and say so.
- Standards — AGENTS.md hard rules 3, 4, 11; docs/TEST_PLAN.md.
- Dependencies — check PR #2 (`codex/onboarding-stability`, conflicting) first so the fix is not duplicated.
- Acceptance — the test passes 10/10 repeats locally and CI is green on the branch; no other e2e test regresses; root cause stated with evidence.
- Validation — `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e`, then the repeated import spec.
- Deliverables — fix and regression coverage, CHANGELOG.md entry, TEST_RESULTS.md entry with the repeat counts, draft PR to main.

### CX-02 • P1 • Done, PR #19 merged • slice the V7 coupon set (no printing)

- Requirement — [V7 supplement, Review before printing](../../reference/charm-cookie-cutter/V7/STANDARD.md) and [P1 release gates](../../reference/charm-cookie-cutter/R23.3-P1/Charm_R23_3_P1_Verified_Profile_Standard.md).
- Objective and context — the coupon check is the open V7 release gate. Only the owner's Windows machine has Bambu Studio 02.09.02.65, so this task needs Codex there. The [coupon README](../research/v7/coupons/README.md) assigns the three receivers to X2D PLA and the handle to A1 PETG, while the supplement says "one plate". Those are two printers, so they are two jobs.
- Owner Codex · reviewer Claude · base `7cb53b3` · branch `codex/cx-02-v7-coupon-slice` · reserved paths `docs/research/v7/coupons/`, `docs/TEST_RESULTS.md` (append only), `tools/validate/out/` (local, untracked).
- Scope — build two native Bambu Studio projects from the committed STEP/STL files: (a) the three receivers on one X2D PLA plate with the R23.5 stamp schedule, 100 % infill, no supports, mouth down; (b) the handle upright on its lugs, A1 PETG, 0.20 first layer then 0.16, 100 % infill, no supports. Use the installed native printer, process and filament presets, and record every overridden value. Slice both with the Bambu Studio CLI and run the repository validator and round-trip checks. Check that the lug top (0.68) and rib top (1.00) land on layer boundaries in the sliced G-code. Exclusions: sending anything to a printer, editing V7 geometry or `v7-wedge.json`, and editing the supplement text (propose the "one plate" wording fix in the report for Claude and the owner).
- Standards — CURRENT_STANDARD.md, V7/STANDARD.md, R23.5 §4–5, P1 gates. AGENTS.md rule 8: report PASS, FAIL or NOT RUN for each gate.
- Constraints — do not commit Bambu presets or G-code if redistribution is unresolved (RELEASE_CHECKLIST); commit only hashes, settings tables and validator output summaries.
- Acceptance — both jobs slice without errors or warnings that the report leaves unexplained; layer-boundary check stated with measured Z values; print time and filament use reported; P1 gate table filled in honestly.
- Deliverables — a results section in `docs/research/v7/coupons/README.md` and TEST_RESULTS.md, the proposed wording fix, and a draft PR. The owner, not Codex, decides whether to print.

### CX-03 • P2 • Done, PR #6 merged • finish unsaved-work protection (PR #6)

- Requirement — PR #5 / [PR #6](https://github.com/BabyBlueKN/Charm-Studio/pull/6) on `codex/project-recovery` (draft, mergeable).
- Objective — bring PR #6 to review-ready against current main.
- Owner Codex · reviewer Claude · base `7cb53b3` · branch `codex/project-recovery` (existing; merge main in, do not rebase published history) · reserved paths `packages/persistence/`, `apps/web/src/state/`, the recovery and open-file UI it already touches, and their tests.
- Scope — merge main, then add or confirm tests for: cancel on the Open prompt keeps the current project; an invalid file leaves the project and autosave untouched; reload with unsaved edits offers recovery; stale autosave timestamps clear after save; a schema-13 V7 project survives the recovery round trip. Exclusions: new persistence features.
- Acceptance — every case above has an automated test with a non-default project, all checks pass, and the PR is marked ready with the completion report in its body.
- Validation — typecheck, lint, unit, e2e.

### CX-08 • P1 • Done (lead, PR #24) • fix the intermittent feature-history e2e failure

`apps/web/e2e/advanced.spec.ts:162` ("feature history on a box ... save and reload") fails now and then in CI: after Select all, Delete and Open of the just-saved file (confirm dialog accepted), `results(page)` returns no object, so `r!.volume` throws at line 202. Seen in run 49175929651 and in PR #17 run 49365570271 (passed on re-run, identical code to a passing PR #6 run); probably also the unidentified local failure during CX-01 verification. Find the race (the Open confirmation, the post-Open evaluation, or the test waiting on stale results) with a deterministic reproduction, fix the cause in the app or the test's wait as appropriate, and prove it with `--repeat-each=20` on that spec. Do not weaken the volume assertion. Reserved paths: `apps/web/e2e/advanced.spec.ts`, plus the Open/load path in `apps/web/src/state` only if the cause is there (coordinate with any active task touching it). Browser tests need CX-05 or a lead run.

### CX-04 • P3 • Ready • rebase PR #13 studio sizing onto main

- Requirement — [PR #13](https://github.com/BabyBlueKN/Charm-Studio/pull/13) on `codex/studio-sizing-and-copy-names` (draft, conflicting).
- Objective — resolve conflicts with main by merging (no force-push), so V7, schema 13 and the balance-point backing growth win wherever they overlap with fitted-contour sizing.
- Owner Codex · reviewer Claude · base `7cb53b3` · branch existing · reserved paths those PR #13 already touches. Wait for CX-01 if `ImportArtwork.tsx` is among them.
- Scope — reconcile the fitted dimensions display and the duplicate-name save limit; retest stale previews and save/reopen round trips with a V7 set, a V6.1 saved project and a text set. Exclusions: changing handle placement or backing-growth rules.
- Acceptance — no conflict markers; all checks pass; the inspector shows fitted dimensions that match the kernel's measured bounds in a test; PR marked ready with completion report.

### Held, not assigned

- **PR #9 multilevel relief** — needs an owner decision on its schema (16 vs main's 13) and handle revision (V6.1 vs V7) before engineering. Claude will write the options.
- **PR #15 CAD MCP** — after CX-01 to CX-04; lower priority than CI and data safety.
- **Physical prints, DuoLock integration and full benchmarks** — wait for CX-02 results and owner print approval.
