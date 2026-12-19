# 14. Benchmark and validation plan

**Already run:** experiments e1 to e14 ([README](experiments/README.md)). **Everything in this file is proposed and has not been run**, unless a row says "measured".

## Models

Use our own generated models or CC0 and CC-BY files, with source and licence recorded. The owner's figures stay private, so tests that need them run only on the owner's machine.

| # | Model | Mainly tests |
|---|---|---|
| B1 | Cube and cylinder | Exact volumes, joints |
| B2 | Figure, arms out (exists, e6) | Limited cuts, support |
| B3 | Chibi figure, no visible neck | Seams without a narrow place |
| B4 | Long hair joined to the head | Curved cut, three parts meeting |
| B5 | Textured AI-style figure, 700k triangles | Colour parts, noise |
| B6 | Same without colour | Shape parts |
| B7 | Crown and jewellery | Thin parts |
| B8 | Open scan with holes | Check and repair |
| B9 | Overlapping shells | False "valid" results |
| B10 | Helmet, 400 mm, hollow | Fit to printer, ring-shaped cut faces |
| B11 | Flat sign, 500 mm | Jigsaw edge, plates |
| B12 | Mechanical bracket, native | Exact path unchanged |
| B13 | Two colours in the same layers (exists, e6) | Purge |
| B14 | 2M-triangle statue | Speed and memory |
| B15 | Dragon with wings and tail | Many limbs, orientation |

## Layers of tests

| Layer | Checks | Runs |
|---|---|---|
| Unit | Planning, scoring, placement, migrations | Every push |
| Geometry | Gates below on B1-B9 | Every push, small sizes |
| Property | Random cuts on random closed shapes: volume kept, nothing overlaps | Every push, fixed seed |
| Worker | Cancel, crash, late result, project switch | Every push |
| Browser | First-time user, keyboard, contrast | Every push |
| Full suite | B1-B15 with time and memory | Before a release |
| Slicer | Best plans in Bambu Studio | Owner's machine |
| Print | Test piece, then B2 and one owner figure | Owner, with consent each time |

## Gates for every cut

| Gate | Limit |
|---|---|
| Each part closed and correctly oriented | 0 open edges |
| Volume kept | relative error up to 1e-6, pegs accounted for |
| Parts overlap | up to 1e-6 of the volume |
| Inner surface crosses skin or itself | 0 triangles |
| Skin away from the cut | vertices within 0.001 mm |
| Colours and part names | kept on every old triangle |
| Number of parts | as previewed |
| Same plan, same machine, twice | same hashes |

The crossing gate comes from a real failure: in e8 all other gates passed on six figures and the surface was still wrong ([06](06-GEOMETRY-ENGINE-ARCHITECTURE.md)).

**Gate self-test:** plant known faults (a crossing, a 0.1 % volume loss, a swapped face, a hole) and confirm each gate catches its fault. This is not a formality: our first crossing check in e12 reported 0 for everything until a planted fault exposed it.

## Finding parts

Hand-label B3-B6 and B15. Report overlap per part (IoU), border distance in mm, number of corrections and clicks to a usable result. Compare colour, shape, and shape plus assistant. Keep failed results.

## Print time and filament

1. Same printer, profile, material and slicer version for both plans.
2. Include joints, all plates, support and purge. Report plate changes and glue steps separately.
3. Label as Bambu Studio estimate.
4. For printed proof: weigh parts and waste, record the printer's own time, at least three prints per plan before claiming a percentage.
5. Report cases that got worse.

## Performance targets

Reference machine: the one in the experiments README. Node figures are measured, browser figures are targets.

| Step | Measured in Node | Target in browser |
|---|---|---|
| Open and check, 1M triangles | import 0.7 s | 3 s |
| Plane cut, 1M | 1.8-2.1 s synthetic; 1.3 s real 1.1M | 3 s |
| Preview while dragging | not measured | 30 frames/s, proxy cut under 100 ms |
| Parts by colour, 700k | 4.5-6.5 s | 8 s |
| Seam from two clicks | 0.12-1.2 s | 1.5 s |
| Curved cut, 700k | 27-52 s, not optimised | 10 s |
| Cancel | not measured | 1 s |
| Longest block of the screen | not measured | 50 ms |
| Peak memory, 1M | not measured in browser | 1.5 GB |

Above 2M triangles: warn and offer a simplified **copy**. Above 4M: refuse with an explanation until tested.

## When something fails

| Failure | What happens |
|---|---|
| File cannot be read | Nothing is added; reason shown |
| Mesh not closed | Opens for viewing; cutting offers repair |
| Cut fails | Last good state stays; place marked; other borders continue |
| Worker crashes or runs out of memory | Restart, reload by hash, offer a smaller copy |
| Late result | Dropped |
| Saving fails | Say so at once; offer a file |
| Slicer missing or another version | Own estimate, clearly marked |
| Assistant gives nonsense | Draft refused; project untouched |
