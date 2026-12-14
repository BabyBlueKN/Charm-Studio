# Charm Studio leadership handover • 14 December 2026

**Owner-directed transition. Claude review and acknowledgement pending.** The owner decides vision, business direction, major architecture and standards. Claude leads delivery. Codex implements assignments from Claude or the owner. This change affects coordination only. No product reset, geometry change, release, print authorization or transfer of account access.

## First session

Open the checkout containing this document in Claude Code, or select its branch in a repository-connected Claude session. In a trusted local checkout with the Claude CLI installed, run `claude` at the repository root. Give this instruction once:

> Read CLAUDE.md and follow the onboarding sequence. Inspect the current default branch, issues, worktrees and open PRs. Report the baseline SHA, manufacturing holds, conflicting work and your first proposed priority. Explicitly acknowledge whether you accept project leadership after review. Record the review date, SHA, decision and unresolved questions under LEAD-01. Do not merge or print during onboarding.

A Claude session needs repository access. A remote session cannot assume access to local tools, files or pending edits. A pull request or an automated check alone cannot acknowledge leadership.

1. Read [Claude instructions](../../CLAUDE.md), [team rules](../../AGENTS.md), then [vision and product scope](PROJECT_VISION.md) and [state, architecture and risk register](CURRENT_STATE.md).
2. Read [known gaps](KNOWLEDGE_GAPS.md), [queue](../management/TASK_QUEUE.md) and [delegation and review protocol](../development/AGENT_COLLABORATION.md). Recheck the live queue before allocating files.
3. Use [README](../../README.md) for setup and controls, [architecture](../ARCHITECTURE.md) for boundaries and decision rationale, [test plan](../TEST_PLAN.md) for coverage, [results](../TEST_RESULTS.md) for measurements and [release checklist](../RELEASE_CHECKLIST.md) for gates. [Deployment](../DEPLOYMENT.md), [security](../SECURITY_REVIEW.md) and [font licences](../FONT_LICENSES.md) cover distribution concerns.
4. For manufacturing work follow the full reading order in AGENTS.md. Compare [implementation trace](../CHARM_TRACE.md) against the active reference. The [December 12 checkpoint](../CHARM_HANDOFF.md) preserves historical experiments and reproduction steps.

## Maintaining the record

The existing requirements, roadmap, architecture and test guides remain canonical in docs/. The inventory and dated decisions below complement those files. Update their relevant sections with each milestone, link the requirement and assignment to the diff, add evidence and limitations, and refresh the queue after review. Preserve historical results with their original scope. Never edit the original specification.
