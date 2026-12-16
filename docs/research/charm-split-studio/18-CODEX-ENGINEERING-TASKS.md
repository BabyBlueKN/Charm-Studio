# 18. Tasks for Codex

Drafts. Claude gives each a free id (`CX-16` onward, check the queue), the base commit and the worktree at dispatch. Each text stands alone.

**Add to every task:**

```text
Owner: Codex. Reviewer: Claude. Base SHA: [sha]. Branch: [branch]. Worktree: [path].
Standards: AGENTS.md; docs/research/charm-split-studio/ 06, 11, 14.
Constraints: write only in the reserved paths. No .git writes, push, network calls, printing or new
dependencies unless listed. No invented results: paste real output. No heavy work on the UI thread.
Validation: npm run typecheck; npm run lint; npm test -- <path>.
Deliver: changes, tests, and the completion report from AGENT_COLLABORATION.md.
If a requirement cannot be met, stop and report why with numbers.
```

| Task | Phase | After | Reserved paths |
|---|---|---|---|
| A Test models | 0 | - | `tools/split-fixtures/**` |
| B Curved cut spike | 0 | A | `tools/split-spikes/membrane/**` |
| C Mesh check | 1 | types agreed | `packages/mesh/src/check/**` |
| D Plane cut | 1 | C | `packages/mesh/src/cut/**` |
| E Independent gates | 1 | A | `tools/split-gates/**` |
| F Importers | 2 | types agreed | `packages/io/src/{glb,obj,threemf}/**` |
| G Joint placement | 4 | D | `packages/split/src/joints/**` |
| H Colour parts | 6 | F | `packages/mesh/src/regions/colour/**` |
| I Plan search | 8 | G | `packages/split/src/search/**` |
| J Slicer helper | 8 | - | `tools/slicer-helper/**` |

## A. Test models
```text
Objective: make B1-B4, B7, B9, B10, B11 and B13 of document 14 by script.
Scope: fixed seed, STL and GLB output, JSON with exact volume, triangles and expected parts.
Faulty copies with exactly one fault each: hole, flipped face, double face, overlap, self-crossing.
Exclude: downloaded models.
Accept: two runs give equal hashes; volumes of B1 match the formula within 1e-6;
every faulty copy differs from its source only in the planted fault.
```

## B. Curved cut spike

Mostly answered by e11. Re-scope before dispatch: rewrite e11 as tested code, remove the last 4 tiny crossings, free memory, remove crumbs, smooth the border line, add B3, B4 and B7.

```text
Objective: separate a surface region from a closed mesh with an inner surface that never
crosses the skin or itself.
Context: experiments/e8-hair.mjs makes closed parts with equal volume, yet e9-strict.mjs finds
163 to 1,755 crossing triangles with the body skin on six figures. Start from both scripts.
Try in order: (1) first rings moved inward along the surface normal; (2) membrane kept inside by a
distance field with a minimum depth; (3) height field over the best plane; (4) tetrahedral method
after DiskScissors, as a plan only.
Accept: on B4, 0 crossings and all gates in 14; time and memory per method; failures listed.
Report honestly if none pass. Claude runs it on the owner's private figures.
```

## C. Mesh check
```text
Objective: checkMesh(mesh): MeshHealth as in document 11.
Scope: open, non-manifold, flipped, inside-out, duplicate, overlapping shells, self-crossing,
invalid numbers, shell count, signed volume. Positions of problems for display, at most 200 each.
Exclude: repair, UI.
Accept: names every planted fault from task A and reports none on the clean models;
overlapping shells are found although Manifold accepts them; 1M triangles in 3 s in Node.
```

## D. Plane cut
```text
Objective: section and cut by plane, limited to chosen loops.
Scope: algorithm "Localised cut" in document 06; loops with holes; source triangle ids through
runOriginalID and faceID; colours and UVs kept; every WASM object freed in finally.
Accept: on B2, cutting one wrist gives 2 parts and leaves the hip unchanged; on B10 the cut face is a
ring; if a piece touches chosen and other loops, return that fact instead of guessing;
volume error up to 1e-6; 100 cuts in one process without growing memory.
```

## E. Independent gates
```text
Objective: check split results without using packages/mesh.
Scope: read the original and parts as files; gates table of document 14; JSON and exit code.
Do not read packages/mesh: this must be a second opinion.
Accept: every planted fault fails exactly the right gate; clean results pass.
```

## F. Importers
```text
Objective: read GLB, OBJ and 3MF into the mesh type of document 11.
Scope: node transforms, units, several objects, vertex colours, UVs, textures as bytes, 3MF colour
groups and Bambu paint kept as raw data; GLB up-axis and unit reported, not applied silently.
Limits from packages/defaults for size, triangles, texture pixels and ZIP expansion; refuse paths
with "..".
Accept: files written by Blender and Bambu Studio give expected size and counts; truncated, huge and
hostile files give an error code, never a crash or hang.
```

## G. Joint placement
```text
Objective: suggest joints for a cut face, as a pure function.
Scope: pseudocode in document 09; input is the face with holes, depth function and limits; output
is joints or a plain reason. Two pegs, one different; then key; then short; then plain face.
Accept: never less than the minimum wall on 1,000 random faces; mirrored input gives mirrored
output; a skirt-like thin shell gives "plain face", not a peg through the skin.
```

## H. Colour parts
```text
Objective: numbered regions from triangle colours.
Scope: rewrite experiments/e7-colour.mjs as typed, tested code: Lab grouping, smoothing that
respects creases, merging small islands, neighbour list with colour distance and border length.
Accept: on B5, 95 % of the surface is in the right region against its known labels; noise and shading
create no region under the size limit; same input, same result; 700k triangles in 8 s.
```

## I. Plan search
```text
Objective: search for split plans as in document 08.
Scope: pure TypeScript; generators, hard rules, scoring and cancel are passed in. Always return the
unsplit model as a candidate. Weights from packages/defaults.
Accept: finds the known best on five small cases checked by trying everything; breaks no hard rule;
same seed, same result; each plan explains its score by term.
```

## J. Slicer helper
```text
Objective: local program that slices one 3MF with Bambu Studio and returns numbers.
Scope: SliceJob and SliceReport in document 13; pattern of tools/printopt/compare.ts; one at a time;
time limit; private temp folder, always cleaned.
Security: 127.0.0.1 only, token and Origin checked, fixed program, argument list without shell, size
limit, no path from the request.
Accept: wrong token, foreign Origin, oversized body and path tricks refused; killed slicer gives an
error, not a hang; report names the version. Real slicing uses the "bambu" lock on the owner's PC.
```

## Review task, for each phase
```text
Read-only. Compare the branch with the phase in document 15. Look for: a gate that cannot fail, late
results, memory not freed, silent geometry change, numbers without a label, words from the "Do not
say" list, licence problems. Report findings by severity with file and line. Change nothing.
```
