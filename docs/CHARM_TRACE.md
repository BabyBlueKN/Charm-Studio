# Charm assignment delivery order and traceability

## Cutter outlines with no room for the profile · 29 December 2026

Proposal of the program, pending owner approval: two sides closer than the cutting edge are joined, slots under 0.50 mm are filled ([current standard](../reference/charm-cookie-cutter/CURRENT_STANDARD.md#proposals-of-the-program-for-outlines-this-profile-cannot-make--29-december-2026)). Implemented in `packages/contours/src/cutter.ts` for R23.5, sizes unchanged, older cutters unchanged. Tests: `cutterGaps.test.ts`, `rim.test.ts`, `narrowBay.test.ts`. Open: a print of a joined neck and of a filled slot.

## DuoLock · 16 December 2026

[R23.5 section 3](../reference/charm-cookie-cutter/R23.5/STANDARD.md), [notes and audit](research/duolock/README.md). Optional on each stamp, off in a new set.
- **Model.** `StampSettings.duoLock`, `CutterSettings.keepLockHoles`, node kind `lockPart`. Schema 15 to 16 preserves nodes.
- **Places.** `placeLocks` (contours) from the stamp alone, for the standard cutter, clear of the handle. The stamp and the cutter use the same two places. A cutter with other sizes is checked and refused when the holes do not fit it. Also refused: a cutter shared with another locking stamp (the places follow each stamp's own picture), a cutter under 11.25 mm, and a mirrored set (the lever turns one way).
- **Kernel.** `duolock.ts` works grooves and ears into the planar faces. `duolockParts.json` holds the loose parts, compiled from CadQuery.
- **Program.** Switches in the stamp's settings (`LockChoices.tsx`), the Locks page of Handles (`LocksStart.tsx`, `lockPlate.ts`), `commands.setSetParts` and `addLockParts`. A stamp too thin for the grooves is made thick enough.
- **Saving.** Shapes only, in the X2D file, as the standard prints the lock parts with the 0.2 mm nozzle.
- **Open.** Nothing printed. The Ø3.20 clip cannot pass rigidly over the Ø4.85 shoulder: try one set of parts first.

## V7.1 glued handle · 16 December 2026

[V7.1 supplement](../reference/charm-cookie-cutter/V7.1/STANDARD.md), from the owner's print test and decision.
- **New sets.** Every way to make a set selects V7.1. Saved V7, V6.1 and V6.0 projects keep their revision, also when their cutter or handle is switched off and on. Schema 14 to 15 preserves nodes.
- **Kernel.** `v71Parts.json` holds the new recess tool; the handle is the released V7 one. The seat cache is kept for each revision.
- **One handle for each stamp.** `isGluedMount`: a list of names and more sizes of a cookie add a handle for every stamp. V7 and push-on handles are still shared.
- **Hole and handle apart.** `setPartDefaults`: a new set has a cutter and the recess, and no handle. `setSetParts` takes `hole` and `handle`; a handle follows the recess, and a backing too thin for the recess is made thick enough.
- **Flat handle V7.1F.** `flatHandle`, `v71FlatHandle.json`, built by `fixedHandleBrep`. It is not a stamp standard: a stamp with no recess keeps V7.1 with the recess off.
- **Sizes.** `handleSizes` (12 to 30, 15 standard), `twistLockSpec(standard, sizeMm)`, `fixedHandleSpec`. `packages/kernel/src/occt/sizes/v71-<mm>.json` is compiled by `research/v7/sizes.py` and loaded when a design uses the size. `handleSizes.test.ts` checks each against `sizes-audit.json`.
- **Choosing.** `HandleChoice.tsx`: the hole, the design with a picture, and the size, on the start pages and in the stamp's properties.
- **Handles page.** `HandlesStart.tsx`, `handlePlate.ts`, `commands.addHandles`: rows of a design, a size and a number or as many as fit, up to 256 handles.
- **Print settings.** `handlePrintDefaults`, `packages/bambu3mf/src/handles.ts`: PLA Tough+, 0.4 nozzle, 0.08 layers to 2.12 mm and 0.20 above. Handles alone save as one 3MF. In a set saved as shapes only they get `A1-Handles.3mf`; in a set saved with a quality they are in the file of the set (or of the stamps) with the same layers, when the nozzle is 0.4 mm and their plate has one filament (`withHandleRecipe`, 2026-12-22). Arrange and new sets put handles on a plate of their own when a design has more than one filament (`placeHandles`); for the rest the save page has a button (`HandleNotes.tsx`). `tools/bambu/check-cookie-set.ts` slices sets and compares them with the standard.
- **A1 cutter recipe, R23.5 section 4.1.** `cutterPrintDefaults`, `withCutterRecipe`: 17 mm cutters, Fine detail as it comes, A1, 0.4 mm nozzle. Read back from G-code (2026-12-22), except the first layer's speeds and the acceleration, which Bambu Studio keeps for the whole file. Not printed.
- **Stamp for two nozzles, 2.50 mm hole.** `fineStampDefaults.ranges` is the table in the V7.1 supplement; `rangesFor2mmHole` is that of R23.5 for older stamps (`fineStampRanges`). Not sliced with the two-nozzle utility, not printed.
- **Words.** The start pages, the part's properties, the check and the save page say how the handle is glued and where to make handles.
- **Open.** Sizes other than 15, PLA Tough+ and the fine-layer recipe have not been printed. First full set, an X2D stamp, glue type, washing and wear. For V7.1F: a print, the joint and the thinnest backing.

## V7 WedgeLock handle · 14 December 2026

[V7 supplement](../reference/charm-cookie-cutter/V7/STANDARD.md) and [design note](research/v7/WEDGE.md).
- **New sets.** Cookie Studio, artwork and text matched sets select V7. Saved V6.1 and V6.0 projects keep their revision and rebuild their unchanged compiled parts. Schema 12 to 13 preserves nodes.
- **Kernel.** The OCCT worker cuts the compiled V7 recess tool and exports the compiled upright handle from `v7Parts.json` (generated by `research/v7/compile_wedge.py`).
- **Placement.** `isBalancedMount` applies the V6.1 balance-point and fixed-angle rules to V7. The clear area is Ø19 (Ø15 plus the 2 mm margin), so automatic and fitted backings grow far less than for V6.1. A fixed backing that cannot hold it at the balance point is refused.
- **Inspector and print planning.** They show "V7 WedgeLock", "two ramped tabs, no boss", the 2.22 upright base and the print hold.
- **Open.** Bambu Studio slicing, the coupon check and physical tests.


## V6.1 handle placement · 14 December 2026

[Handle placement rules](../reference/charm-cookie-cutter/V6.1/STANDARD.md#handle-placement--14-december-2026).
- **Balance point.** `balancePoint` in contours gives the area centroid of the dough-contact face: the raised artwork for deboss, the backing minus the artwork for emboss. The kernel cuts the V6.1 mount there at 0° and reports `balanceX/Y`. It errors with `v6-fit` instead of moving the handle.
- **Backing.** An automatic backing grows a Ø34 pad on the balance point, repeated for emboss until it settles. A fitted shape grows until the mount fits at the balance point. A fixed size is refused.
- **Inspector.** V6.1 has no position or angle controls. It shows the balance point and "locks horizontal, or vertical as an option". A saved manual pose is ignored for V6.1.
- **Unchanged.** R23.3-P1, R23.5 and V6.0 keep their placement search and manual pose.

## V6.1 redesign integration · 13 December 2026

[Active supplement](../reference/charm-cookie-cutter/V6.1/STANDARD.md) and [design note](research/v6/CLICK61.md).
- **New sets.** Cookie Studio, artwork and text matched sets select V6.1 and the R23.5 cutter. Saved V6.0 projects keep 'V6.0' and rebuild the unchanged V6.0 B-reps. Schema 11 to 12 preserves nodes. A V6.0-era app refuses a V6.1 file as newer instead of misreading it.
- **Code.** The defaults expose both revisions (`twistLock`, `twistLock60`, `isTwistLock`, `twistLockSpec`). The kernel selects compiled parts by revision (`v6Parts.json` unchanged, `v61Parts.json` new).
- **Backing.** V6.1 grows an automatic or fitted backing for its Ø34 clear area, so thin and text artwork keep the handle. The cutter follows the grown backing. V6.0 behaviour is unchanged.
- **Inspector and print planning.** They show the revision and the fixed V6.1 dimensions.
- **Release status.** Geometry-only release remains in effect. Bambu Studio slicing, coupon tests, physical qualification and owner print approval remain open.

## V6.0 geometry integration · 13 December 2026

[Superseded for new sets by V6.1](../reference/charm-cookie-cutter/V6.0/STANDARD.md). Cookie Studio, artwork and text use addCookieSet. New matched sets select V6.0 and the R23.5 cutter. Explicit older revisions and workflows without a handle retain their previous defaults. Schema 10 to 11 preserves existing nodes. The inspector shows fixed geometry. The OCCT worker places and cuts the circular recess and exports the upright handle from compiled B-reps. Print planning distinguishes the upright base. Geometry-only release remains in effect. Independent review, P1 slicing and physical tests remain open.

The following study notes describe earlier milestones.

## Pending V6 study · 13 December 2026

[Reversible dimple candidate](research/v6/CLICK.md) replaces the rigid conical seat in the latest experiment. A flat step returns inside the seam. The Ø29.92 envelope, spring loads, unsupported spans and physical release need review. No production changes.

[Concealed seat](research/v6/FLUSH.md) is the preceding rigid study. Both surfaces meet at Ø23.00. This eliminates the exposed flange step. Print tolerance, bridges, preload and reverse retention remain open. No production revision.

[Upright print candidate](research/v6/UPRIGHT.md) retains the reverse cone and reduces the flange step and closing span. The thinner bearing ring and reduced mouth clearance require validation. No approval for manufacturing or promotion.

[Current reverse-cone preview](research/v6/cone.png) supersedes the stepped boss preview. Two flats allow diagonal entry. This geometry-only study removes the spring bridges and stops. Nominally coincident conical lands require tolerance development. Preload, indexing and reverse retention remain open.

The current research coupon uses 4.00 backing and 2.50 recess depth. The 1.50 remaining floor meets the nominal minimum with no tolerance reserve. Production geometry remains unchanged.

[Rounded spring study](research/v6/SOFT.md) revises the [double-flat study](research/v6/ROUND.md). Reverse retention, tolerance and support-free printing remain open. No design approval or change to the active standard.

[Four-track handle and coupon review](research/v6/README.md) on codex/handle-v6-twistlock is isolated research. Coupon approval pending. Zero play, retention, print orientation and fatigue remain unqualified. No production default, saved-project migration, application integration, manufacturing release or amendment to R23.5.

## R23.5 implementation status

New cutters use the R23.5 wall profile, 17 mm height, 0.50 mm edge and 0.35 mm bore clearance per side. Schema 10 preserves earlier cutter profiles and explicit dimensions. The inspector previews changes before adopting the current cutter profile.

Handle V5.1 and native three-plate process schedules remain pending. Stamps and handles retain their R23.3-P1 implementation. The cutter profile label refers to the wall section only. Geometry-only export remains in effect.

Each row depends on the preceding validated operations. Independent diagnostics can run earlier.
The baseline is main 5066966 including 1.1.8 area editing and the imported kit.
Historical phase evidence is in TEST_RESULTS.md. It does not qualify P1.

| Assignment | Existing implementation and modules | Required change and dependency | Status, tests and remaining evidence |
|---|---|---|---|
| 2â€“5 | defaults, document, persistence store explicit dimensions through schema 8 | Version the profile per part and preview changes before adoption | Schema 9 migration, document tests. Legacy settings retained |
| 6â€“7 | contours PNG/SVG, additive/subtractive edits, render cookie view | JPEG, photo rectification and stable semantic masks before region tools | Partial. Existing tracing tests do not cover photographs |
| 8â€“10,14 | contours adaptive draft, typography shaping and backing fit, kernel planar shells | Slim section and clearance, crown and gap checks, delicate engraving depth | Slim sections and engraving suggestions tested. Crown cutter passes 12 independent STL section checks. Mixed relief and full benchmark comparisons open |
| 11 | kernel fin, automatic and manual recess | Straight fit, through hole, fit trials before qualification | Straight V3 volume tests passed for three trials. Printed bridge and retention pending |
| 12â€“13 | Reference/R23_3 coupon CAD | Placement, groove booleans and 0.25 degree sweep after slim rim | Coupon extraction, 0.25° section sweep and offline viewer implemented. Integrated placement, motion and hardware qualification open |
| 28â€“31 | catalog, printopt, bambu3mf and tools resolve older profiles | Separate geometry fallback, native A1 and X2D provenance, round trip and validator | Browser fallback tested. Two local R4 benchmark slices passed utility validation. Native and physical gates open |
| 15â€“21,34 | document commands, history and kernel worker | Authenticated provider adapters and validated draft commits | Dimension proposals and worker rebuilds tested with mock responses. Live credentials and currency budgets open |
| 22 | No external server | Authenticated session with shared validated registry | Local stdio one-shot proposal harness passed. Third-party client tests open |
| 23â€“27 | Existing manual edits and print strategies | Conversion, inspection, review, preferences and slice comparisons after validated tools | Read-only second opinion tested with mocks. Other advanced workflows open |
| 32â€“40 | web, render, tools/validate and Playwright | Measure performance, security and benchmarks Aâ€“E across completed operations | Open. R21 BOY 75 crown available. Wattson projects located separately in Downloads |

Imported connected regions now support a readable preview and scoped XY movement through the inspector, assistant and MCP. Semantic recognition, mask splitting and photographic rectification remain open.
