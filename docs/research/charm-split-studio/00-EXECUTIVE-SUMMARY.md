# 00. Summary and decisions

Research finished 2026-12-16 on commit `4c9e7f8`. No product code was changed. Nothing was printed.

## Short answer

**Yes, Charm Studio can do this, on your own computer, without paying for AI.** Opening large figures, straight cuts, pegs and finding parts by colour already work in experiments. **Cutting off curved parts such as hair now works in a test on all six of your figures**: closed parts, with 4 microscopic crossings left instead of 7,568. Still open: those last 4, small catches when pulling the hair off, speed in the browser, and a real print.

## What we know

| | Evidence |
|---|---|
| Your six figures (0.5 to 1.1 million triangles) open in 0.4-1.1 s and cut straight in 0.7-1.3 s | measured, outside the browser |
| Main hair found as one area on 5 of 6 from the colours in your files, no AI. On figure 4 the bun is separate; figure 5 came out striped | measured, judged by eye |
| Hair as a separate closed part on 6 of 6, with bow, crown and flowers still attached. **No crossings on 4 figures, and 4 tiny ones (at most 0.0014 mm) on the other 2**; the first method had 7,568 | measured with a separate check |
| Hair slides off in one move only after trimming small spots, at most 0.6 % of the body's visible surface | measured by computer, not printed |
| SnapSplit3D finds parts well, even without colour. Its "split all" left areas uncut on 4 of the 5 figures we saw finish | seen |
| SnapSplit3D's pegs made holes in the skirt of 2 figures; opening a file during a cut mixed two projects, twice | seen |
| A test figure in 4 parts: 70 instead of 94 min, 31 instead of 34 g on the A1 | Bambu Studio estimate, simple shape, no pegs |
| Two colours on one A1 plate: 618 min and 170 g. On two plates: 95 min and 28 g | Bambu Studio estimate, close to the best case |

The two hair results are not a fair race: SnapSplit3D got simplified files without colour and cut everything; we used the full files with colour and cut only the hair.

## The plan

Imported models get their own engine (Manifold) next to the exact one Charm has now. Colour finds parts first, then shape, then your assistant names them. A split is a recipe you can always change. Checks decide whether a part may be saved. Details: [06](06-GEOMETRY-ENGINE-ARCHITECTURE.md), [07](07-AI-SEGMENTATION-RESEARCH.md), [11](11-DOCUMENT-SCHEMA-AND-API.md), [15](15-IMPLEMENTATION-ROADMAP.md).

## The 17 questions

1. **Are all modes possible?** Yes in principle. Straight cuts, fit to printer and colour are low risk; curved cuts look promising after the first test; "print better" depends on how well estimates rank plans.
2. **What runs only in the browser?** Everything except real slicing and the assistant.
3. **What may use outside computing?** Slicing through Bambu Studio on your PC, and your own Claude or Codex through MCP. Both optional.
4. **Is a separate mesh engine needed?** Yes. The current one took 12 s to load 39,600 triangles; your figures have up to 1.1 million.
5. **Strongest libraries?** Manifold for cutting, three-mesh-bvh for picking, meshoptimizer for previews. Geogram or manifold-rust for repair, still to be tested.
6. **Reusable parts of the Blender add-on?** Four ideas, no code ([02](02-SNAPSplit-BLENDER-SOURCE-ANALYSIS.md)).
7. **What makes SnapSplit3D easy?** Colours show parts at once, one button cuts, pegs appear by themselves, parts move apart ([03](03-SNAPSplit3D-UX-ANALYSIS.md)).
8. **What would be better?** Four pictures to choose from, a preview of everything a cut touches, no silent leftovers, Cancel that works, real print numbers before saving ([10](10-UX-UI-SPECIFICATION.md)).
9. **Which AI is ready?** Pictures to a general assistant that names numbered areas fits best. It was not tested live here. Several strong 3D part models have licences we must avoid ([04](04-LICENSING-AND-IP.md)).
10. **Seams without AI?** Yes: the neck of a test figure was found within about 1 mm in 0.1-1.2 s. Not yet tried on your figures.
11. **How to measure time savings?** Slice both versions with the same profile, all plates and joints included; then weigh and time real prints ([14](14-BENCHMARK-AND-VALIDATION-PLAN.md)).
12. **Less support and purge?** Try turning the part first. For colours, remove them from shared layers; on the X2D use both nozzles first ([08](08-PRINT-OPTIMIZATION-ALGORITHMS.md)).
13. **Highest risks?** Parts that cannot come apart, joints that do not fit, curved cuts on other kinds of models ([16](16-RISK-REGISTER.md)).
14. **What first?** The curved-cut test is done. Next the peg print and browser speed, then engine, import, straight cut and pegs (phases 0-4).
15. **Is buying SnapSplit3D Pro necessary?** No. It was useful for comparison and is no longer needed for this plan.
16. **What must you decide?** See below.
17. **Which experiments come first?** Curved cut without crossings (S1, done: 4 of 6 fully clean, 2 nearly), speed in the browser (S2), and a small printed peg test on your A1 (S3).

## Your decisions

| | Question | Recommendation |
|---|---|---|
| D1 | Start now, or after the first real cookie set (C4)? | **Decided: build after C4.** The two remaining small tests can come earlier |
| D2 | May imported models follow their own rule, "the stored mesh is the truth"? | Yes; nothing works without it |
| D3 | Is everything SnapSplit3D does the goal, or first the useful core? | Same goal; release the core (phases 0-4) first |
| D4 | Print one small peg test on the A1? | Yes, once the test file is ready |
| D5 | Allow a small helper program that starts Bambu Studio? | Yes, in phase 8, optional |
| D6 | May the assistant see pictures of a model? | Yes, asked once per project |

## Documents

[01 Competitors](01-COMPETITIVE-RESEARCH.md) · [02 Blender add-on](02-SNAPSplit-BLENDER-SOURCE-ANALYSIS.md) · [03 SnapSplit3D](03-SNAPSplit3D-UX-ANALYSIS.md) · [04 Licences](04-LICENSING-AND-IP.md) · [05 Requirements](05-PRODUCT-REQUIREMENTS.md) · [06 Engine](06-GEOMETRY-ENGINE-ARCHITECTURE.md) · [07 Finding parts](07-AI-SEGMENTATION-RESEARCH.md) · [08 Print better](08-PRINT-OPTIMIZATION-ALGORITHMS.md) · [09 Joints](09-CONNECTOR-ENGINEERING.md) · [10 Screens](10-UX-UI-SPECIFICATION.md) · [11 Data and interfaces](11-DOCUMENT-SCHEMA-AND-API.md) · [12 Assistant](12-MCP-INTEGRATION.md) · [13 Printers](13-PRINTER-AND-SLICER-INTEGRATION.md) · [14 Tests](14-BENCHMARK-AND-VALIDATION-PLAN.md) · [15 Roadmap](15-IMPLEMENTATION-ROADMAP.md) · [16 Risks](16-RISK-REGISTER.md) · [17 Claude prompt](17-CLAUDE-CODE-MASTER-PROMPT.md) · [18 Codex tasks](18-CODEX-ENGINEERING-TASKS.md) · [19 Sources](19-RESEARCH-SOURCES.md) · [20 Other splitters and ideas](20-OTHER-SPLITTERS-AND-IDEAS.md)
