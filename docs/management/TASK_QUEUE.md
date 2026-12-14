# Coordination queue • 14 December 2026

Use [the protocol](../development/AGENT_COLLABORATION.md) for claims and reports. Claude owns prioritization. These are review recommendations, with no new engineering assignments. Recheck [issues](https://github.com/BabyBlueKN/Charm-Studio/issues) and [PRs](https://github.com/BabyBlueKN/Charm-Studio/pulls) live. Prefer one shared issue per significant task.

## LEAD-01 • owner assignment • Codex → Claude • awaiting review

- Objective and context — transfer coordination without interrupting existing development. Base 7cb53b3, branch codex/leadership-handover.
- Scope and deliverables — agent instructions, onboarding, code and history inventory, risks, task exchange, documentation pointers and validation record. No product edits.
- Standards and constraints — AGENTS.md, active references and owner directive. Preserve pending edits and protect private information.
- Dependencies — Git history, project documentation, live issue and PR state, available local clients.
- Acceptance — trace product decisions to evidence, separate branches from shipped behavior, establish usable delegation and document gaps. Claude independently reviews and records acknowledgement here or in the linked review.
- Validation — inspect source and references, check local links and diff, run build, static checks, tests and safe delegation probe. See [results](../TEST_RESULTS.md).
- Claude acknowledgement — **pending**. Record reviewer, date, reviewed commit, decision, follow-up and first priority.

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

### LEAD-01 completion report • Codex • awaiting Claude

- Implementation — updated AGENTS.md, CLAUDE.md, README.md, CHANGELOG.md, docs/CHARM_HANDOFF.md and docs/TEST_RESULTS.md. Added docs/handover/{PROJECT_HANDOVER,PROJECT_VISION,CURRENT_STATE,KNOWLEDGE_GAPS}.md, docs/management/TASK_QUEUE.md and docs/development/AGENT_COLLABORATION.md.
- Decision and deviation — reused canonical architecture, roadmap, requirements and test documents in place to avoid parallel specifications. No executable changes.
- Evidence — local build, lint, typecheck, 474 tests, seven browser checks, 70 local link targets and read-only CLI probe passed. See TEST_RESULTS.md for scope.
- Risks and limitations — older branches may restore conflicting instructions or defaults. Main CI, independent review, Claude invocation and manufacturing gates remain open. No acceptance inferred.
- Git — review the LEAD-01 commit on codex/leadership-handover against 7cb53b3. Record the reviewed SHA above.
