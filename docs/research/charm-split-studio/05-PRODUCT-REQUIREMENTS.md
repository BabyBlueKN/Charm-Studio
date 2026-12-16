# 05. Product requirements

Extends [PRINT_READY_PARTS](../../design/PRINT_READY_PARTS.md) (W-23 to W-26). Where they differ, that document wins until the owner decides otherwise.

**Goal:** someone who has never used CAD opens a model, sees good ways to split it, picks one, and gets printable parts that fit together, with honest numbers.

**Flow:** Open → Check → Choose how to split → Preview and adjust → Joints → Lay flat → Arrange plates → Check → Save for printing. Every step works by hand; nothing needs AI, an account or a paid service.

## Requirements

| ID | Requirement | Accepted when |
|---|---|---|
| R1 | Open STL, 3MF, OBJ, GLB. Ask for units when the size is doubtful | Colours, UVs and part names survive where the format has them |
| R2 | Check the mesh and explain problems in plain words | All cases in experiment e3 are named correctly; nothing is repaired silently |
| R3 | Plane cut: drag, snap, exact numbers, several planes | Same input gives the same cut after reopening |
| R4 | **Limit a cut to chosen regions** | A plane through a wrist leaves the hip it also crosses untouched |
| R5 | Curved cut: draw a line, or a loop round the model, then edit points | Two closed parts, or a refusal that says where it failed |
| R6 | Natural seams: hover to see one, or two clicks "this part / that part" | The neck on the synthetic figure is found within 2 mm of its narrowest band |
| R7 | Parts by AI, through MCP only | Regions get names; the AI chooses region numbers and never writes geometry |
| R8 | Refine: pick, brush, grow and shrink, merge, split, smooth, lock | Each is one undo step |
| R9 | Fit my printer: try turning first, then the fewest cuts | Every part, joints included, fits the usable area |
| R10 | Print better: compare plans by time, filament, support, purge, parts, visible seams | Best plans are sliced; the label says "estimated" or "Bambu Studio estimate" |
| R11 | Split by colour and map to filaments, merging tiny spots | Texture noise does not create parts; the user sets the smallest part |
| R12 | Joints: pegs, keys, dovetails, magnets, plain face first | Inside the wall, no collisions, gap kept; sizes say "not tested" until printed |
| R13 | Everything stays editable; cuts recompute | Changing cut 1 updates cut 2 and its joints, or marks them broken |
| R14 | Never resize silently | Any scaling is an explicit user action |
| R15 | Same operations for buttons and MCP | One command layer, shared tests |
| R16 | **Parts by colour without AI** | On the six owner figures: main hair is one region on all six after at most two merges or brush strokes |
| R17 | **Every confirmed region is cut, or the app says exactly which border failed** | Split all on the six owner figures: no silent leftovers |
| R18 | A joint never breaks a visible surface | Wall depth checked; no hole in the skirt cases of 03 |
| R19 | Jobs cannot mix projects | Opening a file during a cut never changes the new project; regression test |
| R20 | Grid, jigsaw, hollow, sockets, inlays, snap-locks, hinges, ball joints with motion test | Parity list below; phases 7 and 9 |

**Out of scope:** voxel repair by default, in-app 3D AI models, strength in kilograms, cloud accounts.

## Parity with SnapSplit3D Pro

The owner asked on 2026-12-16 for everything that tool does, if possible. All of it can be built with our own code and design. "Better" is the target, not yet a result.

| Their capability | Ours | Phase | What should be better |
|---|---|---|---|
| Plane cut | Flat cut | 3 | Preview; cut only chosen limbs |
| Edit cut points | Edit the line | 5 | Buttons stay in place |
| 360 Loop, Freehand, Snap Loop | Draw a cut; Follow a crease | 5 | Never cuts what lies behind; Cancel works |
| Auto-Segment, four levels | Find parts: by colour, by shape, by assistant | 6 | Real names; merge suggestions instead of 47 pieces |
| Pick region, paint, merge, smooth, new part | Same abilities | 6 | One undo step each |
| Split All | Split all | 6 | No silent leftovers |
| Peg, magnet, flat | Same | 4 | Wall check; clearance per printer and filament |
| Socket, inlay, snap-lock | Same | 9 | Print-tested values |
| Double hinge, ball joint, motion test | Same | 9 | Collision check while moving |
| Grid split, labels | Grid, with fewest cuts | 7 | Starts from "does it already fit?" |
| Wave Lock, jigsaw | Interlocking edge | 7 | |
| Hollow with cutaway | Hollow | 9 | Drain holes and lowest wall shown |
| Explode, X-ray, tags, measure, scale | Same | 3 | |
| Saves by itself, reopens where you were | Same | 2 | Projects cannot mix |
| STL and 3MF in a ZIP | Same, plus plates for A1 and X2D | 7 | Times and filament before saving |
| Cloud projects | Not planned | | Local files stay the rule |

## Conflicts with existing decisions

| Brief | Existing decision | Resolution |
|---|---|---|
| Split Studio now | Cookie cutter first; W-23 to W-39 wait for C4 | **Owner decides** (see 00) |
| ONNX, WebGPU, cloud AI | AI through MCP only, no API keys | MCP first; browser models stay an optional later experiment |
| Meshes exported | "Never export from display meshes" | Amend rule 1: for an imported model, its stored mesh is the source geometry. It is still never called exact |
| Eleven tools in the rail | About seven choices in simple mode | Seven in simple mode, rest in All tools ([10](10-UX-UI-SPECIFICATION.md)) |
| Validated printer exports | Unverified exports are geometry-only | Keep the gates |

## Natural language

"Separate the hair from the head" → region names → one proposal. "Split this so it fits my A1 without reducing its size" → Fit my printer with scaling forbidden. The assistant may only call the tools in [12](12-MCP-INTEGRATION.md).
