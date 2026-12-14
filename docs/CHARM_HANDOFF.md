# Charm CAD development checkpoint · 2026-12-12

> Historical checkpoint. Start with the [leadership handover](handover/PROJECT_HANDOVER.md) for current work. Preserve the procedures below as dated evidence.

Branch `codex/charm-r23-p1` starts at synchronized main `5066966`. Local work only. The pre-existing untracked .claude directory belongs to the owner. See [traceability](CHARM_TRACE.md), [evidence](TEST_RESULTS.md) and [assistant setup](CHARM_ASSISTANT.md). Read AGENTS.md and its linked standards before resuming. The master assignment is in the original Codex chat attachment.

## Resume here

The region drafts from stash 0b97959b are integrated. Leave the stash intact. The temporary Playwright config is unnecessary for production preview tests. See CHARM_ASSISTANT.md for the workflow. The previous Edge run finished with 47 passes and one skip. Run node --import tsx tools/validate/charm-benchmark.ts followed by tools/validate/.venv/Scripts/python.exe tools/validate/charm_sections.py for the crown cutter.

## Inspect a straight DuoLock trial

After npm install and validation environment setup, run the following from the repository root. Choose an unused output filename. The generator preserves supplied dimensions and print orientations.

```powershell
& ./tools/validate/.venv/Scripts/python.exe tools/charm_coupons.py tools/validate/out/fit-trial.zip --viewer
```

Extract the ZIP and open joint.html in Edge. Drag to orbit, use Sweep or the quarter-degree slider, and compare locked and parked positions. Hide individual components to see the rail, groove, ring and two pin halves. Part separation is an exploded illustration. The area readout applies to the assembled joint, including hidden parts. Use --help for fit options or --sweep for JSON without the viewer. A ZIP alone does not indicate a successful check. Inspect unexpected_sampled_overlap in manifest.json and peak_static and peak_moving in sweep.json.

## Remaining work

- The crown cutter passed the sampled section checks. Validate the full 75 mm and Wattson designs. Finish mixed relief, photo cleanup, semantic editing, adaptive depth and typography verification.
- Integrate the DuoLock parts and check the entire motion and access envelopes. The ZIPs in tools/validate/out are coupons only. R23-interactive.zip contains the offline viewer.
- Keep P1 geometry-only until native profiles, separate material solids, actual placement, round trip and toolpath checks pass. The installed bundle lacks mixed-nozzle rules and differs from the catalog. The verifier now reports all accessible comparisons (18 passed, 28 failed). STEP checks need FreeCAD. Wattson logs are under tools/validate/out/wattson-*/run.log. Do not print those audit jobs.
- Complete companion hardening, provider tests with authorized credentials, artwork tools, streaming, cost budgets, external client interoperability and advanced workflows. Independent review, print trials and physical qualification remain open.
