# Current Charm cookie-cutter manufacturing standard

**R23.3-P1 + Handle V3 (straight recess / friction fit)** — owner approved 2026-12-12.

Read these two files in full before designing, modeling, changing manufacturing defaults or exporting a cookie cutter/stamp:
- [Master image-to-print execution prompt](R23.3-P1/Charm_R23_3_P1_Handle_V3_Codex_Master_Prompt.md)
- [Mandatory verified printer-profile and 3MF release gate](R23.3-P1/Charm_R23_3_P1_Verified_Profile_Standard.md)

Precedence: explicit current job requirements > these current standards (P1 for printer profiles, V3 for handle, R23.3 for DuoLock, R23.1 slim cutter as inherited) > archived reference files. Older geometry rows in AGENTS.md, docs/GEOMETRY_SPECIFICATIONS.md and existing code defaults describe legacy implementation state when they conflict; do not treat them as current manufacturing requirements. Migrate packages/defaults, schema and regression tests explicitly when implementing changes, never silently mutate existing saved projects. Preserve application architecture, security, licenses, and testing requirements.

## Reference package status
**Imported and verified on 2026-12-12.** The two linked standards remain unchanged and take precedence over the archived README, prompts, models and presets. The importer retained the [original nested archive](R23.3-P1/Charm_Cookie_Cutter_Standard_R23_3_Reference_Kit.zip) and verified all 157 extracted files under [R23.3-P1](R23.3-P1/), including the original [Reference hierarchy](R23.3-P1/Reference/).

| Source | Verified SHA-256 |
|---|---|
| Downloaded starter kit | `61d3e722bdab6eabceb8d67718546cb3c61174ed3406c6657c0c3144a1870e25` |
| Retained nested reference ZIP | `bb9c2928a492f3a412f49eab1aa8ff3356995fa4d9db1e1811b3b5455183cd87` |

Import checks passed for all 37 STL meshes (Trimesh volume checks), 15 3MF packages (ZIP integrity, model XML and triangle indices across 105 meshes), and both embedded G-code MD5 checksums. All 51 extracted preset files matched the corresponding project metadata byte for byte. JSON and XML parsed, including 10 JSON validation reports. All eight Python sources compiled without execution. All nine OpenSCAD sources passed delimiter checks only. They were not rendered.

**Release gates remain open.** The archive contains historical examples and R23.3 coupons. A fully integrated R23.3 cutter and stamp with Handle V3 and a verified native A1 profile remain outstanding. P1 profile audit, native round trip, slicing and physical qualification were **NOT RUN** for this import. Use installed native profiles and the linked release gates. Never send archived jobs to a printer without authorization.

Both Claude and Codex must read this page and the linked standards on every relevant job. Keep the same source of truth; do not duplicate conflicting specifications into separate agent files.

## Reproduce or verify the import locally
From the repository root, run:

```powershell
python tools/import_charm_reference_kit.py "$env:USERPROFILE\Downloads\Charm_R23_3_P1_Codex_Starter_Kit.zip"
```

The importer checks both SHA-256 hashes, restores missing files and refuses to overwrite differing existing files. It leaves the two linked engineering standards unchanged.
