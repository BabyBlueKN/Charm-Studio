# Current Charm cookie-cutter manufacturing standard

**R23.3-P1 + Handle V3 (straight recess / friction fit)** — owner approved 2026-12-12.

Read these two files in full before designing, modeling, changing manufacturing defaults or exporting a cookie cutter/stamp:
- [Master image-to-print execution prompt](R23.3-P1/Charm_R23_3_P1_Handle_V3_Codex_Master_Prompt.md)
- [Mandatory verified printer-profile and 3MF release gate](R23.3-P1/Charm_R23_3_P1_Verified_Profile_Standard.md)

Precedence: explicit current job requirements > these current standards (P1 for printer profiles, V3 for handle, R23.3 for DuoLock, R23.1 slim cutter as inherited) > archived reference files. Older geometry rows in AGENTS.md, docs/GEOMETRY_SPECIFICATIONS.md and existing code defaults describe legacy implementation state when they conflict; do not treat them as current manufacturing requirements. Migrate packages/defaults, schema and regression tests explicitly when implementing changes, never silently mutate existing saved projects. Preserve application architecture, security, licenses, and testing requirements.

## Reference package status
The two authoritative Markdown standards are committed. The binary starter kit and nested CAD/STL/3MF reference archive still require local import; do not claim they are present until verified. Use the original downloaded starter kit (SHA-256 61d3e722bdab6eabceb8d67718546cb3c61174ed3406c6657c0c3144a1870e25). Its nested `Charm_Cookie_Cutter_Standard_R23_3_Reference_Kit.zip` has SHA-256 bb9c2928a492f3a412f49eab1aa8ff3356995fa4d9db1e1811b3b5455183cd87. Extract its contents into `R23.3-P1/` preserving the `Reference/` hierarchy. Archived presets and G-code are historical evidence, not verified native projects or instructions to print. Use installed native profiles, actual slicer validation and physical qualification gates. Never send archived jobs to a printer without authorization.

Both Claude and Codex must read this page and the linked standards on every relevant job. Keep the same source of truth; do not duplicate conflicting specifications into separate agent files.

## Import the complete binary kit locally
From the repository root, run:

```powershell
python tools/import_charm_reference_kit.py "$env:USERPROFILE\Downloads\Charm_R23_3_P1_Codex_Starter_Kit.zip"
```

The importer verifies both SHA-256 hashes, extracts the exact nested reference archive, retains the original archive, and refuses to overwrite differing existing files. After verifying the result, update the status above, stage the reference folder only, commit and push. The Markdown standards are already committed; no application code changes are required for the reference import.
