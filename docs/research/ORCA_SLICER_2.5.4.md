# Orca Slicer 2.5.4: what Charm Studio should build

Research only, no code. Written 2026-12-19 (Claude). Orca facts are from the official GitHub releases and wiki, read the same day. Charm facts are from `docs/memory/PROJECT_STATE.md`, [WORKSPACE_REDESIGN](../management/WORKSPACE_REDESIGN.md), [PRINT_READY_PARTS](../design/PRINT_READY_PARTS.md), `packages/bambu3mf` and `apps/web/src/printing`.

## 1. Orca Slicer releases

| Version | Kind | Date (year inferred, pages show none) | Notes |
|---|---|---|---|
| **v2.5.4** | **Latest stable** | 14 Dec 2026 | Maintenance: crash fixes; support enforcers honour "On build plate only"; ironing of the support interface on Tree Slim/Strong/Hybrid; a modifier that only changes sparse-infill flow is applied; height-range deletion fixed; cutting one copy no longer rotates the others; filament presets stay yours when a 3MF reopens; X2D support-only filaments go to the Bowden nozzle |
| v2.5.3 | Stable | 28 Nov 2026 | Embossed text stays on every copy in Bambu Studio projects; spiral vase on a painted model; overhang speed with height-range modifiers fixed; arrange keeps room by the prime tower |
| v2.5.2 | Stable | 21 Nov 2026 | Per-filament prime volume; STEP imports with missing faces fixed; Measure and Assemble on stretched objects; Tree Hybrid fix |
| v2.5.1 | Stable | 14 Nov 2026 | Height ranges follow Z shrinkage compensation; copies keep their own height ranges; spiral vase with height ranges; cleaner Fill Multiline paths; reload from disk (Ctrl+Shift+R) |
| **v2.5.0** | Stable, the feature release | 7 Nov 2026 (list page) | Python plugins and plugin hub; belt printers; colour mixing; Texture Displacement tool; experimental Design tab (parametric sketches); IDEX/IQEX parallel printing; toolhead collision volumes; Speed Dial; **Precise Seam modifiers**; new infill options; Bambu H2C and A2L; mixed nozzle sizes on H2D and X2D; scarf seam banding fixed; Bambu process presets default to Grid infill |
| v2.5.0 alpha / beta / rc | Pre-releases | 27 Oct to 1 Nov 2026 | Superseded by 2.5.0 |
| nightly-builds | Rolling pre-release | 21 Nov 2026 | Not a numbered build |
| v2.4.0 to 2.4.2 | Older stable | before 2.5 | 2.4.0: Orca Cloud, Z anti-aliasing contouring, Expert mode; 2.4.1: reworked skirt/brim generator, Windows ARM64; 2.4.2: fixes |

**No beta, rc or nightly is newer than 2.5.4.** Orca's own changelogs only cover changes since the previous stable, so features of 2.5.x are in the 2.5.0 notes.

Reading for Charm: 2.5.1 to 2.5.4 are almost all fixes. The 2.5.x lines that touch Charm's world are: **height ranges and modifiers are being hardened** (good news for our `layer_config_ranges`), **embossed text and Bambu Studio projects interoperate**, **cut and arrange fixes**, **X2D support filament routing**, and **Precise Seam modifiers** (new). Nothing here forces a change in Charm. Orca also reads Bambu Studio 3MF projects, so one export serves both slicers.

## 2. What Charm already has (verified in code or roadmap)

- **Height-range settings** in the 3MF (`layer_config_ranges.xml`, `HeightRange` in `packages/bambu3mf/src/writer.ts`). The Fine detail quality uses them: fine layers for the picture and the last 5 mm of the cutter, thicker layers for walls and backing (`exportQuality.ts`).
- **Per-object and per-part settings** in `model_settings.config` (`ObjectInput.settings`), including the standard R23.5 settings (100 % zig-zag, 3 walls, Arachne, no support, 0.004 mm resolution).
- **Multi-colour painting** by triangle (`paint_color`, up to 16 filaments) and a filament library (W-22).
- **Quality presets** Fast / Fine detail / Ultra fine detail, and "Shapes only"; files with settings are named `-NotSliced`.
- **Per-part supports** Off / Normal / Tree, written as `enable_support`, `support_type`, `support_threshold_angle` (`withPartSupports`, CX-33).
- **Way up** with No support / Least support / Strongest (W-24, CX-33, awaiting review). This is Charm's equivalent of Orca's auto-orient, and better aimed.
- **Exact cut** (`planeCut`, W-25), **pegs and dovetails**, **hollow**, **split at joints or by colour** (CX-34, in review), several plates and arrangement (`packages/catalog/src/plates.ts`).
- **Text** with open fonts (`packages/typography`), made as real geometry, not as an Orca emboss object.
- **Prime tower placement** and Bambu printer/nozzle profiles for A1 and X2D.

Not found in the code: fuzzy skin, brim ears or any brim setting other than `no_brim`, seam position settings, support painting or blockers, calibration pieces, ironing, scarf seam, arachne/bridge tuning per part.

## 3. Sorting

### Charm already has it
Height-range settings, per-object settings in the 3MF, multi-colour painting, per-part supports, auto-orient (as "way up"), cut tool and connectors (exact, and better than Orca's), hollow, arrange onto plates, text and emboss (as real geometry), assemblies in the sense of a matched set.

### Charm should build (details in section 5)
Support blockers and enforcers as part volumes; seam placement per part; brim ears or a small brim for tall thin parts; fuzzy skin on a chosen face (cookie texture, grips); ironing for flat tops; calibration/test pieces (fit test, per-printer gap) tied to W-31; scarf seam / seam hiding on stamps and handles; bridge and overhang tuning for the splitter's connectors; a modifier volume (settings for a region) for the splitter; first-layer / elephant-foot care for cutters; Orca-version awareness in the 3MF.

### Leave to the slicer
Colour mixing, Texture Displacement, IDEX/IQEX and other multi-tool work, belt printers, plugins, flow and pressure-advance calibration, speed dial, per-printer prime volume, tree/organic support generation (Charm only chooses on/off and type), arc fitting, Fill Multiline and infill patterns beyond the standard, G-code viewer, cloud sync, device and send-to-printer, print-time estimate (the slicer is the truth), toolhead collision, spiral vase mode.

## 4. Top 10, ranked

Ranking: cookie cutters first, then the 3D Splitter goals (save filament, print faster, no support), and everything usable by a non-technical person with one choice, not a dialog of settings.

1. **Brim (mouse ears) for tall, thin or small-footprint parts.** Cutters and handle parts are thin walls that peel off the plate; a lifted corner ruins a 4 to 6 hour print. Ears are tiny, add almost no filament, and break off cleanly. One switch, "Keep corners down". Writes `brim_type` and related keys per object.
2. **Support blockers and enforcers as real part volumes.** Lets the splitter say "no support here, but yes under this eye" and lets Charm keep the cutter's cutting edge clean. Directly serves "avoid support" and "save filament". Orca 2.5.4 just fixed enforcers, so the behaviour is fresh and stable.
3. **Seam placement per part.** On a stamp or cutter the seam is the one visible defect on the pressing face. Put it on the back, on a sharp corner, or aligned. Plain choice: "Hide the seam at the back".
4. **Fit-test and calibration pieces** (receiver test, gap test, tiny "will it print" tile) with the printer, nozzle and filament recorded. Already planned as W-31 and the NOT TESTED labels on connectors; this turns them into data the app uses.
5. **Modifier volumes (settings for a region).** Higher density or more walls only around a connector or the handle neck, lower everywhere else. Saves filament and time in the splitter without the user touching slicer settings. Builds on the existing height-range writer.
6. **Ironing for flat, visible tops** (stamp backs, name tags, handle tops). Smooth top with one switch; only worth it on top faces that are flat.
7. **Scarf seam / seam smoothing** where Orca and Bambu Studio both support it, for the visible joint on split parts (S6 "Clean seams"): the print itself hides the line.
8. **Fuzzy skin on a chosen face** (grips on handles; texture on non-food decorative parts). Not for any food-contact face. Needs the paint attribute in the 3MF, so effort is higher.
9. **Elephant-foot compensation for the cutter's first layer** from a measured number, tied to the fit test. The standard forbids extra XY clearance, so this must be per printer and labelled NOT TESTED until measured.
10. **Slicer preset awareness**: read the user's Orca or Bambu Studio version and flag keys the target slicer does not know (Orca 2.5 vs Bambu Studio 02.09). Prevents silent drops of the settings above.

Left out of the top 10 on purpose: calibration of flow and pressure advance (slicer's job), colour mixing, and anything IDEX/belt.

## 5. Full table

Effort: S = a day or less, M = a few days, L = a week or more. "Shared 3MF" says whether the setting is expressed as keys that **both Orca Slicer and Bambu Studio read**. Key names below are stated from Bambu/Orca's shared lineage and must be verified against a sliced round trip before shipping (the repo's rule: nothing is verified until sliced).

| # | Feature | Group | User benefit | Effort | Depends on | Shared 3MF metadata? |
|---|---|---|---|---|---|---|
| 1 | Brim ears / small brim | Build | Thin cutters stay on the plate; almost no filament | S to M | Per-object settings (exists); a "tall thin" test from the part's footprint | Yes: `brim_type`, `brim_width`, ears keys are process keys in both. Ear placement is per object and generated by the slicer, so no painting needed |
| 2 | Support blockers / enforcers | Build | No support where it would damage the cutting edge; support only where needed; saves filament | M | Part volumes in 3MF (`model_settings.config` volume type); way-up result (CX-33) | Yes: both read part type "support blocker/enforcer" in a part's `subtype`. Verify naming round trip |
| 3 | Seam placement | Build | Clean pressing face | S | Per-object settings | Yes (`seam_position`, `seam_gap`); Orca 2.5 Precise Seam modifiers are Orca only, skip |
| 4 | Fit-test / calibration pieces | Build | Right clearance per printer and filament; makes NOT TESTED labels real | M | W-31, a test plate | No new metadata; plain parts plus a recorded measurement in the project |
| 5 | Modifier volumes (region settings) | Build | Strong where needed only: saves filament, faster | M | Volume support in writer; splitter connectors | Yes: modifier parts with per-volume settings are a shared Bambu/Orca structure |
| 6 | Ironing on flat tops | Build | Smooth, glossy tops | S | Flat-face detection (exists in face snap) | Yes: `ironing_type`, `ironing_*`. Per object |
| 7 | Scarf seam | Build | Invisible seam on split parts | S | Seam setting (item 3) | Orca has scarf seam keys; Bambu Studio's support is newer and partial. Write only where both read it, else leave to slicer |
| 8 | Fuzzy skin on a face | Build | Grip and texture on handles | L | Face painting in 3MF | Orca has a painted fuzzy-skin attribute; Bambu Studio's painted fuzzy skin is not identical. Needs round-trip check; otherwise whole-object `fuzzy_skin` only (works in both) |
| 9 | Elephant-foot / first layer compensation | Build | Cutter edge size matches design | S | Fit test (item 4) | Yes: `elefant_foot_compensation`. Conflicts with the standard's "no extra XY clearance" unless owner-approved after measurement |
| 10 | Slicer version awareness | Build | Fewer silently dropped settings | S | None | No new metadata; reads Orca/Bambu version strings |
| 11 | Height-range settings | Has | Fine layers where it matters | done | - | Yes, already written |
| 12 | Per-object settings | Has | Standard cookie settings | done | - | Yes |
| 13 | Multi-colour painting | Has | Colour parts | done | - | Yes (`paint_color`) |
| 14 | Per-part supports on/off/tree | Has | One switch | done | - | Yes |
| 15 | Auto-orient | Has (as Way up) | Best position for support or strength | done, in review | - | n/a |
| 16 | Cut tool, connectors | Has | Exact splits | done | - | n/a, parts are plain meshes |
| 17 | Text / emboss | Has | Names and stamps | done | - | n/a, real geometry |
| 18 | Arrange | Has | Plates | done | - | Yes |
| 19 | Assemblies | Has (matched sets) | Cutter, stamp, handle together | done | - | n/a |
| 20 | Hollow | Has | Saves filament | done | - | n/a |
| 21 | Support painting | Slicer | Detailed hand painting | - | - | Charm offers blockers and enforcers instead (item 2) |
| 22 | Colour mixing, Texture Displacement | Slicer | - | - | - | Orca only |
| 23 | Flow, pressure-advance calibration | Slicer | - | - | - | Printer-specific |
| 24 | Multi-tool, IDEX, belt, plugins, cloud | Slicer | - | - | - | Not CAD |
| 25 | Spiral vase, arc fitting, infill patterns | Slicer | - | - | - | The standard sets infill |
| 26 | Print-time and filament estimate | Slicer | - | - | - | The slicer is the truth |

## 6. Cautions

- Every feature that changes print settings is a settings change in an **unverified, unsliced** file. The existing name suffix `-NotSliced` and the open owner decision on print settings (W-60) apply to all of them. Nothing here may be called verified without a slice.
- The cutter standard (R23.5) sets walls, infill, supports and XY compensation. Items 1 to 9 must not override those without the standard-change rule in AGENTS.md. Brim ears, seams and ironing do not touch those keys; elephant-foot compensation does.
- Fuzzy skin and any texture must never go on a food-contact face. "Food safe" is never claimed.
- Non-technical default: each item is one plain switch with a safe default (off, or "Automatic"), no key names, in line with FRIENDLY_UI.

## 7. Suggested order

1. Items 1 and 3 (brim ears, seam): small, cookie-first, shared keys.
2. Item 2 (blockers and enforcers) with the splitter work S7/S8, then item 5.
3. Item 4 with W-31, then item 9.
4. Items 6, 7, 10; item 8 last.

## Sources

- [Orca Slicer releases](https://github.com/OrcaSlicer/OrcaSlicer/releases)
- [v2.5.4](https://github.com/OrcaSlicer/OrcaSlicer/releases/tag/v2.5.4), [v2.5.3](https://github.com/OrcaSlicer/OrcaSlicer/releases/tag/v2.5.3), [v2.5.2](https://github.com/OrcaSlicer/OrcaSlicer/releases/tag/v2.5.2), [v2.5.1](https://github.com/OrcaSlicer/OrcaSlicer/releases/tag/v2.5.1), [v2.5.0](https://github.com/OrcaSlicer/OrcaSlicer/releases/tag/v2.5.0)
- [Orca wiki home](https://github.com/OrcaSlicer/OrcaSlicer/wiki) and [release index](https://github.com/OrcaSlicer/OrcaSlicer/wiki/releases_index)
- Charm: [WORKSPACE_REDESIGN](../management/WORKSPACE_REDESIGN.md), [PRINT_READY_PARTS](../design/PRINT_READY_PARTS.md), `packages/bambu3mf/src/writer.ts`, `apps/web/src/printing/exportQuality.ts`

Not read: the 2.5.0 alpha and beta notes and the 2.4.x pages; the 2.5.1 to 2.5.3 items are partly from a summary.
