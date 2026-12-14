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

Schema 11 adds a separate relief design draft. No scene conversion or export change. See RELIEF_HANDOFF.md.

The experimental relief worker uses separate 4 mm primary and 2 mm transfer targets. Only disjoint features on one connected backing are supported. No production standard or printer settings changed.

Relief preview cutter uses defaultCutterSettings and silhouetteCutter. Compatibility checks use the straight passage only. DuoLock remains open.

printopt reliefRegions describes physical boundaries only. Native slicing schedules and verification remain pending.

R23.5 cutter fixture correction covers height, mid-taper and near-edge sections. Existing export validation 77/77. Native catalog mismatch blocks release.

P1 hold. Diagnostic CLI runs confirm the installed slicer version differs from the exporter target. Native round trips changed filament_prime_volume in all six generic projects. See TEST_RESULTS.

## PR 8 review and R24.0 trial boundary, 2026-12-13

Reviewed cd099ef against the active index, R23.5 and P1. Keep PR 8 in draft. The universal procedure correctly defers activation. Three risks prevent promotion.

1. A profile pin identifies the requested baseline. It cannot certify the whole assembly. Cutter walls use R23.5, while the implemented stamp recess and handle remain R23.3-P1. The geometry-only report now lists actual settings and per-part revisions. V5.1, flat-lip DuoLock, collision and shared-wall checks remain open.
2. A hollow outline alone conveys no transfer intent. Schema 13 accepts explicit backing-plane transfer data only. Independent floor elevations, local transitions, exact extraction-path checks, scene linkage, repeatable approval and manufacturing export are pending. The separate trial worker cannot authorize manufacture.
3. Source tags cannot certify interaction paths. Require the same approved master through real offline image, text, shape, AI and MCP adapters, including locks, custom bore sizing, approval, actual working-face and transfer proof at every relevant height, and round trips. The procedure's numbers are explanatory. At promotion replace repeating size and trial literals with references to normative fields.

[Current authority](../reference/charm-cookie-cutter/CURRENT_STANDARD.md) governs engineering requirements. [Bundled profile](../packages/defaults/src/manufacturing.json) is the single runtime input for its listed dimensions, common process targets and plate identities. Its sourceCommit identifies the approved reference snapshot. Other implementation parameters and historical component profiles remain in packages/defaults. Keep historical values independent from future changes. Update sourceCommit and profileVersion with reviewed changes, retain a resolver for earlier pins before changing versions and run packages/document/src/manufacturing.test.ts. The test checks selected normative clauses, not every parameter or manufacturing rule. Unsupported pins fail closed. Saved dimensions are stored on parts. Schema 12 and earlier receive null provenance. Explicit top-level settings keys describe command inputs, not human attribution. Artistic edits, source sizing intent and printer overrides need separate adapter capture.

Approval, P1, native slicing and physical qualification are independent gates. Do not change CURRENT_STANDARD.md, AGENTS.md or CLAUDE.md to promote the trial before the coordinated release. Keep the [procedure](../reference/charm-cookie-cutter/GENERATE_COOKIE_CUTTER.md) and [proposal](../reference/charm-cookie-cutter/R24.0/PROPOSED_STANDARD.md) pending.

Sizing trial. KernelClient.sizeArtwork computes a new artwork proposal against the finished automatic backing or an explicit cutter bore. It returns the scale and three measured spans without mutating the source. The existing image dialog still sizes the artwork before the root and backing offsets. Do not advertise finished-size conformance for that path until Claude connects the shared operation at preview and acceptance. See RELIEF_HANDOFF.md.

Claude R1 response. Preview uses drafted root material and attaches each nested root to the smallest enclosing counter floor. Transfer interiors stay reserved. R5 accepts a backing input in preview and height planning, with scene linkage pending. R7 clarifies recessed-only travel. The converter now keeps explicit transfer colour and fill separate from generic hollow geometry. R2 local transitions and R6 picking remain pending.

PR 9 sizing follow-up supersedes the earlier ImportArtwork limitation. The dialog now re-traces for the requested stamp or cutter bore, verifies the result with worker construction outlines and commits that trace. Source sizing and explicit XY boxes remain available. Schema 14 records proportional sizing intent on new stamp artwork and leaves historical designs unchanged. Shape cutter height and edge changes are tracked separately from defaults. Existing profile and mechanical release holds apply.

PR 9 export review. The local worker reads actual terminal CAD face polygons and compares their once-reflected region with the readable master. The dialog shows the working face and registered impression, cutter lip and inside spans, clearance and component revisions. The geometry ZIP records the reviewed spans. The review covers the source part in local coordinates. Final scene transforms, downstream modifications, full rear assembly, reimported toolpaths and physical behavior require separate verification. Acknowledgement expires on edit. Native release remains held.

PR 9 R2b. A convex clockwise counter of up to 512 edges can lose short chamfers without losing draft. Construct each side by clipping its swept edge against all other draft planes. Validate the resulting root and OCCT solid. Fail closed on collapse or unsupported reductions. New triangle ownership is display-only. Trial travel, capacity and transfer contact remain planar predictions. The experimental draft stays separate from the production scene.

## Trying the standard cookie workflow on PR 9

1. Import a PNG, JPEG or SVG locally. Select a debossing or embossing cookie set and keep the cutter enabled. Check the background and trace before sizing.
2. Leave the finished stamp size unchanged for the bundled default. If the cookie itself must fit a specific span, select **Inside cutter bore** and enter that span in millimetres. Do not add clearance yourself. **Source artwork** controls a different measurement. Check the stamp, inside bore and outside spans together.
3. If using the paired local companion, review any proposed changes and check the new trace before adding it. The sizing operation works offline without an assistant. Save the native project to retain sizing intent and part revisions.
4. Request an export. In **Review cookie design**, compare the impression to the intended readable artwork, check the working face and cutter, and verify dimensions. Use **Back to design** to correct problems. Review again after edits. Geometry-only files require separate slicer setup and verification.

The experimental relief panel is a separate preview. Edits there do not change the parts exported from the scene.

### Owner benchmarks on PR 9

Use fixtures/artwork/BENCHMARKS.md for image regressions. The jumpsuit exposed a spacing repair that sealed a source opening. Identify missing original counters by overlap and smallest enclosing owner. Undo growth in those counters, union back the original islands, then retain the existing area and hole guards and rerun width analysis. Review thin walls and gaps before manufacture. The conventional stamp and cutter stay separate from relief drafts. The worker reports limited draft corners in readable coordinates. The editor draws them without altering the trace.

### Short edges in relief outlines

The experimental worker tries a straight wall sweep when conventional drafting would reduce the angle. Each line moves along its outward normal, with its vertices at intersections of adjacent lines. If a short edge disappears, the neighbouring faces share its last vertex and continue toward the backing. Reject a collision with a remote edge, an unstable reversal, a ring disappearing entirely or work beyond the bounded solver. The root, cavity, inter-feature and OCCT checks still apply. The fallback does not implement arbitrary loop splitting or shared tall and short walls.

In the relief editor, select an included feature and choose **Check feature alone**. This uses a temporary single-feature backing and its own press reference height. Use **Check whole design** for actual neighbours. Changing the selection or draft ends inspection. The document, excluded features and export scene are unchanged. A single-feature check cannot approve an assembly.

### PR 9 V6 integration

R23.5 plus the V6.0 seat, handle and upright orientation are the active target. Schema 15 preserves the earlier profile pin and per-part settings. Profile 2 selects V6 for new matched sets. Geometry-only approval reads the terminal face polygons after the fit and web checks. Manufacturing construction still cuts the rear using the exact V6 tool. Saved old mounts are not resized. The relief editor remains experimental.

Capture both relief traces with BENCH_DUMP during apps/web/e2e/benchmarks.spec.ts. From the repository root, run node_modules/.bin/vitest.cmd run --config tools/validate/owner-relief.config.ts with the same directory for matched cutter and V6 seat placement assertions. The default capture location for replay is tools/validate/out.

PR 9 — prepareTrace estimates finished size in the imaging worker. Apply requires measured CAD bounds within tolerance. The owner-relief replay checks the backing and matching bore separately from the R23.5 + Handle V6.0 production path.

### PR 9 review boundary

The shared contour sweep limits apply to relief review. R11 filters by a conservative horizontal reach before the exact moving-point test. R12 limits near-reversal motion and reports changed facet angles. R13 returns the original width and midpoint for the first classified closing gap. The sharp-notch coupon is refused by strict mode. A review solid does not authorize export. The conventional fitted backing now reserves the V6 seat envelope without cutting a second recess. That envelope participates in backing cache keys and cutter sizing.

The label bridge checks expiry on access and consumes authorization before delivery. Test production preview with simulated providers and the local stdio transport. The MCP adapter counts 128 KiB of input bytes before decoding. The approved settings and migrations remain in the versioned profile and document modules.

## Multilevel integration · 13 December 2026

PR 11 (71de034) → d38d92f profile 3, schema 16 editable text f182409, measured draft checks 73e9f80 and 7b5302d, balance-point backing review c314340, V6.1 unsimplified seat 850c31b, repeat-travel proof reuse 901bfd6. See [handoff](RELIEF_HANDOFF.md) and [contact proof](review/multilevel/composed-review.svg). The 1° threshold remains provisional. Catalog mismatch and missing mixed-nozzle rules block P1. No job approval, qualified slices or physical tests.
