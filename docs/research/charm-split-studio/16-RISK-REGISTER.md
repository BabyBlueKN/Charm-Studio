# 16. Risks

Chance and damage are judgement (low, medium, high), not measurements.

| # | Risk | Chance | Damage | What we do | Warning sign |
|---|---|---|---|---|---|
| 1 | **Curved cuts look valid but are not** | medium (first method 6 of 6, new method 2 of 6, at most 0.0014 mm) | high | Nearest-surface cut; crossing gate; refuse instead of guess | Crossing count above 0 |
| 2 | A cut is valid but the parts cannot come apart | high | high | Pull test; trim after asking; split hair in two; glue-only cut | Over 0 % blocked area |
| 3 | Joints do not fit on the owner's printer | high | medium | Test piece first; "not tested" label | Owner needs sanding |
| 4 | Parts by colour fail on shaded or single-colour files | medium | medium | Shape regions, brush, assistant | Many corrections |
| 5 | Savings are smaller than expected, or negative | high | medium | "Do not split" in every comparison; slice it | Own and slicer ranking differ |
| 6 | Browser memory runs out | medium | high | Fresh worker, freed objects, copy with fewer triangles | Over 1.5 GB at 1M |
| 7 | Silent change of geometry | low | high | Gates, hashes, reports | Volume or skin gate |
| 8 | Data lost by schema 15 or the asset store | low | high | Added fields only, migration tests, old build kept | Any schema 14 difference |
| 9 | Projects mix through late results | medium | high | Project id and revision on every job | Regression test R19 |
| 10 | Manifold 4.0 is very new | medium | medium | Pin; run on 3.5.5 too; adapter | Different results |
| 11 | Takes time from the cookie cutter | high | medium | Owner decides order; first version is phases 0-4 | C4 slips |
| 12 | Built twice with W-23 to W-26 | medium | medium | Map ids in phase 0 | Two joint modules |
| 13 | Licence trap in an AI model | medium | high | List in [04](04-LICENSING-AND-IP.md); check parent weights | Label says MIT, source does not |
| 14 | Unknown patents | unknown | low for personal use | Search before any commercial use | Plan to sell |
| 15 | Too close to SnapSplit3D's look | low | medium | Own screens and words; review at phase 3 | Reviewer mistakes one for the other |
| 16 | Film characters in test figures | medium | medium | Private use; not in repo, screenshots or demos | Wish to sell |
| 17 | Assistant proposes nonsense or is tricked by text in a file | medium | low | Drafts only, checks, user's click | Refused drafts |
| 18 | Slicer helper misused by a web page | low | high | Token, Origin check, fixed program and arguments | Failed security test |
| 19 | Bambu Studio update changes results | high | low | Store the version; no mixed comparisons | Version differs |
| 20 | Too much to learn in one screen | medium | high | Seven choices; first-time user tests | User asks what to press |

**Three worst: 2, 3 and 1.** Number 1 is nearly solved in the first test; 2 and 3 need a print.

## Open questions

Curved cuts on other kinds of models; browser speed and memory; real joint values; how well our estimates rank plans; picture transfer over MCP in both clients; second-nozzle limits with joints; whether SnapSplit3D sends models to its server for AI.
