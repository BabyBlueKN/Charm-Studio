# Charm CAD pause checkpoint · 2026-12-12

Branch `codex/charm-r23-p1` starts at synchronized main `5066966`. Local work only. The pre-existing untracked .claude directory belongs to the owner. See [traceability](CHARM_TRACE.md), [evidence](TEST_RESULTS.md) and [assistant setup](CHARM_ASSISTANT.md). Read AGENTS.md and its linked standards before resuming. The master assignment is in the original Codex chat attachment.

## Resume here

The checkout contains the working implementation. A separate local Git stash `0b97959b6bc06c12430df7848261e86b5ae8192c` holds two unconnected region editor drafts and a temporary Playwright config. Inspect with `git stash show -u --stat 0b97959b`. Restore selectively from its third parent. The drafts need a moveStampRegion command, stable region identity, inspector integration, selection-aware assistant context and regression tests. They are deliberately outside the build.

Check .charm-finaledge.log for the final Edge run on port 5219. The initial sandboxed Playwright job failed to launch Edge and stalled during cleanup. Use the isolated config or restart Vite before rerunning. No test requires a physical printer. No keys or API calls were used.

## Remaining work

- Fix the reduced rim extension on concave profiles without losing clearance or changing approved artwork. Validate the full 75 mm and Wattson designs. Finish mixed relief, photo cleanup, semantic editing, adaptive depth and typography verification.
- Integrate the DuoLock parts and check the entire motion and access envelopes. The two local ZIPs in tools/validate/out are coupons only.
- Keep P1 geometry-only until native profiles, separate material solids, actual placement, round trip and toolpath checks pass. The installed bundle lacks the rules file expected by the catalog verifier. STEP checks need FreeCAD. Wattson logs are under tools/validate/out/wattson-*/run.log. Do not print those audit jobs.
- Complete companion hardening, provider tests with authorized credentials, artwork tools, streaming, cost budgets, external client interoperability and advanced workflows. Independent review, print trials and physical qualification remain open.
