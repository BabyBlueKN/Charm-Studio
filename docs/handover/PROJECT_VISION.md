# Product intent and decision history

The [original owner brief](../SPEC_ORIGINAL.md) and [numbered acceptance criteria](../REQUIREMENTS.md) describe a professional local-first CAD tool for people who design and print functional objects, from beginners importing artwork to experienced CAD users controlling dimensions and manufacturing details. The cookie and text studios solve a recurring problem. A drawing can look right on screen yet lose its counters, reverse its lettering or fail to fit its cutter after manufacture.

The intended advantage is continuity from artwork and editable parameters through an exact solid, a readable impression, matched hardware and independently checked output. The owner wants the ease of a specialist workflow with room for general parametric CAD. No competitive benchmark, pricing model or customer segments beyond these use cases are established here.

Preserve the priority order in REQUIREMENTS §0. Correctness, reliability, manufacturing practicality and data integrity come before interface refinements and speed. Optimize elapsed plate time only within finish, strength and accuracy constraints. Preserve human approval for ambiguous artwork and manufacturing decisions. Users should be able to work locally without an AI provider.

## Decisions and alternatives

| Evidence | Decision and reason |
|---|---|
| [Architecture §2](../ARCHITECTURE.md), e694264 | OCCT supports exact features and STEP. Mesh-only modeling could not meet that requirement. Typed package interfaces allow future changes without coupling the renderer to the kernel. |
| a3793c6, a21f781, [roadmap](../ROADMAP.md) | Progressive rendering and hardening followed modeling. Historical phase completion does not qualify later workflows. |
| 04043bf, 6639266 | V3 belongs to saved designs. The rename to Charm Studio retained prior storage identities for continuity. |
| af6183c, b5ad53c | Partial profiles omit critical machine and material behavior. Preserve the geometry fallback. Ship standard changes with program behavior and regressions. |
| 9d7fde2, [current index](../../reference/charm-cookie-cutter/CURRENT_STANDARD.md) | Coupon motion studies inform DuoLock. Flat lip and through-holes replace blind seats. R23.5 withdraws the readable-face onesie because the impression reverses. |
| 71de034, [V6 review](../review/v6-twistlock/REVIEW.md), 4e5caf5 | V6.1 addressed V6 fit risks. V7 simplifies installation and removes springs while retaining balance and lock direction. Avoid cross-revision substitutions. |
| 80a72ed, 7cb53b3 | Fusing ramp and stop blocks removed internal faces. The current coupon set compares three fits. Predictions still need physical evidence. |
| Owner directive, 14 December | Claude coordinates priorities, research, architecture, standards, debt, independent review, documentation and releases. Codex retains engineering responsibility within assignments. Owner authority is unchanged. |

Open design space includes tracing quality, interaction design, performance, verification coverage and tooling. Bring strategic changes, changes to dimensions or approval policy, licensing decisions and new external data flows to the owner with evidence, alternatives and tradeoffs.
