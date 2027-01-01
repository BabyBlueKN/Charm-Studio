# Current Charm cookie-cutter manufacturing standard

**R23.5 with Handle V7.1 WedgeLock, glued in, and the flat DuoLock lip** is the current design standard for new matched sets. The V7.1 supplement, then V7, takes precedence for the handle, seat, backing and orientation. Files carry print settings only when the user picks a quality (19 December 2026, below). **Hold printing:** the handle fit has been chosen by the owner's print test; the first full set and owner print approval remain open.

- [V7.1 WedgeLock supplement](V7.1/STANDARD.md): current for new sets. The V7 handle in a recess 0.10 mm tighter, glued in, one handle for each stamp. New sets come without a handle: handles are printed many to a plate. A stamp with no recess takes the flat handle V7.1F, glued on. Both kinds come in whole sizes from 12 to 30 mm, 15 being the standard and the only one printed.
- [V7 WedgeLock handle and seat supplement](V7/STANDARD.md): the base that V7.1 changes; saved V7 projects keep and rebuild their V7 parts. A Ø15 × 2.5 recess with a quarter-turn wedge lock that tightens toward its 45° stop, a flush tapered base and no springs or boss. The [handle placement rules](V6.1/STANDARD.md#handle-placement--14-december-2026) carry over and take precedence over other layout choices: the handle sits on the stamp's pressing balance point so force is spread evenly, its standard lock is horizontal, and the vertical lock remains an option.
- [V6.1 handle and seat supplement](V6.1/STANDARD.md): superseded for new sets. Saved V6.1 projects keep and rebuild their V6.1 parts.
- [V6.0 handle and seat supplement](V6.0/STANDARD.md): superseded for new sets. Saved V6.0 projects keep and rebuild their V6.0 parts. V6.0, V6.1 and V7 parts do not interchange; V7 and V7.1 use the same handle.

- [R23.5 manufacturing instructions](R23.5/STANDARD.md)
- [P1 printer-profile and 3MF release gates](R23.3-P1/Charm_R23_3_P1_Verified_Profile_Standard.md)

Explicit owner job instructions take priority. Apply R23.5 for geometry, approval, plate assignment and slicing, and retain P1 verification requirements. The historical V3 master prompt and older archived targets are superseded. Migrate application defaults, schema and regression tests explicitly. Preserve saved projects.

Maintain future standard and specification revisions in the public [Charm-Studio repository](https://github.com/BabyBlueKN/Charm-Studio) and update this index when the active revision changes. Apply every revision to the program and its regression tests in the same pull request as required by AGENTS.md. See [implementation status](../../docs/CHARM_TRACE.md).

## Print settings in saved files • 19 December 2026

The owner allows saved files to carry print settings, with a choice of quality: **Fast**, **Fine detail** (the default) and **Ultra fine detail**, or **Shapes only** as before. Every choice keeps section 4 of R23.5 on each cookie part: 100% zig-zag fill, three walls, Arachne, supports off, zero extra XY clearance, 0.004 mm resolution and 0.010 mm gap closing. The cutter's last 5 mm and raised detail print finer than the walls and backing. The program does not slice these files: they are named *NotSliced* and are not verified under P1. The section 6 slicing and release steps still apply before a set is released. Designs of handles only keep the [handle settings](V7.1/STANDARD.md#printing-handles).

**Arachne for small text and artwork** (owner, 1 January 2027: "make sure whenever printing small text or art work on cookie cutter, ensure the wall generator is set to Arachne"). A file with cookie parts says Arachne for the whole print, so loose text, shapes and opened models beside the set have it as well. Shapes only carries no settings: set Wall generator to Arachne in Bambu Studio.

## Filament • 16 December 2026

The owner prints every cookie-cutter part in **Bambu PLA Tough+** for now. This replaces PETG for handles and PLA for cutters and stamps wherever an older page names them. Raised details keep the filament chosen for them. Handles use fine layers up to the back face of the stamp and normal ones above it: see [Printing handles](V7.1/STANDARD.md#printing-handles). No fit has been tested in PLA Tough+.

## Cutter profile • 12 December 2026

Use the 17.00 mm overall cutter height and 0.50 mm cutting edge from section 2 of R23.5 on all new jobs. Retain the straight bore, 2.00 mm lower wall and existing lip geometry. Older cutter dimensions and plate examples are superseded.

### Outlines this profile cannot make • 29 December 2026

**Approved by the owner on 30 December 2026, from a picture of cutters with and without the two rules. No size above changes:** the 0.35 mm gap, the 2.00 mm wall and the 0.50 mm cutting edge stay as they are. On some outlines two sides of a cookie come so close together that these sizes leave no room for each other. For those places only, the program does the following on cutters of R23.5:

1. **No wall thinner than the cutting edge.** Where the two bores beside each other leave less than the 0.50 mm cutting edge between them over more than 1.5 mm, the cookie stays in one piece there. Open space behind such a neck is then not cut out. The part says so, as a warning from 100 mm² on, and a bigger cookie is the way to keep it.
2. **No slot narrower than 0.50 mm** between two walls or lips, longer than 1.5 mm, at the height where it would be. It is filled. Pointed ends of inside corners stay.

Cutters of older standards keep their outline. The values are `cuttingEdgeMm`, `minBladeGapMm`, `cutterTightLengthMm` and `closedSpaceAdvice` in `packages/defaults`; the tests are in `packages/contours/test/cutterGaps.test.ts`. Neither rule has been tried in a print.

## Print time and infill

Use **100% infill on every part**. Optimize total plate time with the section 4.1 cutter schedule and section 5 stamp backing ranges. Preserve surface finish, fit and precision. Sparse trial settings in test records are historical comparisons.

## A1 cutter printing

Apply the [section 4.1 cutter recipe](R23.5/STANDARD.md#41-a1-cutter-printing--17-mm-profile) to 17 mm cutters only. The final 5 mm uses finer layers and slower walls. The sideways handle schedule applies only to historical handles. Retain P1 checks.

## DuoLock lip revision

**The lock is optional on each stamp** (owner, 16 December 2026: "some stamps don't need that"). Without it the stamp has no grooves and its cutter has no ears and holes, unless the holes are kept on purpose for a cutter that is also used with a locking stamp. The lock parts have one size and are printed on plates of their own. The program starts a new set without the lock, because no lock has been printed and the clip is on hold. Geometry, choices and audit: [DuoLock notes](../../docs/research/duolock/README.md). A stamp with the lock needs at least 3.55 mm of backing, plus the depth of any engraving.

Use the [Ø4.15 parking through-holes](R23.5/DuoLock_through.png) in section 3. Blind seats and swept channels are superseded.

## Historical Handle V5.1 reference

Use the [V5.1 through-hole detail](R23.5/Handle_V5_1.png) and section 2 of the current standard. The V5 mesh below supplies the uncut body only. Apply the new bore before review. V5 and V5.1 share the same stamp mount.

Inspect the [drawing](R23.5/Handle_V5_Smooth.png), [sideways handle](R23.5/Handle_V5.stl), [6 mm boss coupon](R23.5/Boss_6mm_coupon.stl) and [mesh audit](R23.5/mesh_audit.json). The meshes are comparison fixtures in millimeters. Use the dimensional standard for exact CAD. Pre-V5 handles and stamp recesses are incompatible. Verify fit and retention on printed parts before production.

## Historical R23.3-P1 import
**Imported and verified on 2026-12-12.** The importer retained the [original nested archive](R23.3-P1/Charm_Cookie_Cutter_Standard_R23_3_Reference_Kit.zip) and verified all 157 extracted files under [R23.3-P1](R23.3-P1/), including the original [Reference hierarchy](R23.3-P1/Reference/).

| Source | Verified SHA-256 |
|---|---|
| Downloaded starter kit | `61d3e722bdab6eabceb8d67718546cb3c61174ed3406c6657c0c3144a1870e25` |
| Retained nested reference ZIP | `bb9c2928a492f3a412f49eab1aa8ff3356995fa4d9db1e1811b3b5455183cd87` |

Import checks passed for all 37 STL meshes (Trimesh volume checks), 15 3MF packages (ZIP integrity, model XML and triangle indices across 105 meshes), and both embedded G-code MD5 checksums. All 51 extracted preset files matched the corresponding project metadata byte for byte. JSON and XML parsed, including 10 JSON validation reports. All eight Python sources compiled without execution. All nine OpenSCAD sources passed delimiter checks only. They were not rendered.

**Release gates remain open.** The archive contains historical examples and R23.3 coupons. P1 profile audit, native round trip, slicing and physical qualification were **NOT RUN** for this import. Use installed native profiles and the linked release gates. Never send archived jobs to a printer without authorization.

Both Claude and Codex must read this page and the linked standards on every relevant job. Keep the same source of truth; do not duplicate conflicting specifications into separate agent files.

## Reproduce or verify the import locally
From the repository root, run:

```powershell
python tools/import_charm_reference_kit.py "$env:USERPROFILE\Downloads\Charm_R23_3_P1_Codex_Starter_Kit.zip"
```

The importer checks both SHA-256 hashes, restores missing files and refuses to overwrite differing existing files. It only restores the historical reference package.
