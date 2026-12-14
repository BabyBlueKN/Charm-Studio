# Charm assignment delivery order and traceability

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

Handle V5.1, integrated DuoLock mounts and parking holes, and native three-plate process schedules remain pending. Stamps and handles retain their R23.3-P1 implementation. The cutter profile label refers to the wall section only. Geometry-only export remains in effect.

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
