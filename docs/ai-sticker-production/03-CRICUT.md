# Cricut feasibility · desk research only

## Precision mode proposal for Phase 3

[Cricut's process](https://help.cricut.com/hc/en-us/articles/360009387274-How-to-Print-Then-Cut-in-Design-Space) uses Design Space sensor marks. Follow its same-session workflow. Printing a saved PDF separately risks changing sensor mark size. If the Windows print dialog offers a PDF destination, treat it as an inspection experiment only. Match paper and orientation, disable fitting, measure at 100% and compare against direct printing. Charm's plain PDF has no sensor marks.

[Paper limits](https://help.cricut.com/hc/en-us/articles/360009429814-How-large-can-I-Print-Then-Cut) depend on machine, sheet and shape. Do not assume the whole Letter rectangle is available. Test a single transparent composite with six separated opaque shapes, an intentional hole, nested islands and printed borders. Record imported bounds, transparent padding loss, operation, bleed toggle and contour count in preview. Confirm physical width from known visible bounds. Reject missing or joined cuts. Split incompatible material, pressure or cut-depth jobs. Whether Maker 4 preserves these paths is unverified.

## Maximum Paper Mode experiment for Phase 4

[Cricut Attach](https://help.cricut.com/hc/en-us/articles/360009380514-How-to-use-Attach-in-Design-Space) preserves relative placement. Absolute mat origin and SVG whitespace retention remain unknown. Import outlines as Basic Cut, verify dimensions and Attach. Measure a known rectangle and distributed targets before using customer sheets. Separate print X/Y error from import scale, offsets, skew, rotation and mat reload error. Fit correction per printer, stock and mat, then validate on unseen sheets across repeated reloads. Report worst radial error against 0.5 mm. Keep experimental until qualified. Review any removable guide for roller and carriage clearance separately.

## Desktop integration

No supported public job API identified in this review. Check [current terms](https://cricut.com/legal) and vendor permission before automating. First inspect Windows accessibility elements for project creation, upload, selection, size, operation, Attach, prepare and material. Require version allowlist, observed postconditions, bounded retries for idempotent steps, private diagnostic capture with consent and manual resume on ambiguity. Never retry a physical operation. Require explicit operator confirmation for both printing and cutting. No automation or registration marks in Phase 1.
