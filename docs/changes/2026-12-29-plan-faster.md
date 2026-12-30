## Changelog

### "Split it for me" waits less for the list of parts (2026-12-29)

- Before the plan, rough places are tried smooth. That takes about half as long on a made-up figure of 60,000 triangles, with the same result: the model is searched through quicker, what changed is found by numbers instead of names, and the nearest old skin is found without going through all of it.
- Finding the coloured parts goes over the borders of the colours with less work, and small specks are measured once instead of in each round. Same parts.

## Test results

### The same plan in less time (2026-12-29)

- `packages/mesh/test/quickSearch.test.ts`: the tree over triangles is laid out as before, node by node, also for triangles of no size and all in one place; the nearest of many points is the one that going through all of them gives, also among equally near ones; the triangles that only one of two meshes has are the same as when told by names.
- Old and new compared on the made-up figure: smoothing before the plan 19.5 and 9.3 s of processor time (one run each), coloured parts 1.2 and 1.4 s; the same places, distances, parts and colours. Large figures: not in this note, see the pull request.
