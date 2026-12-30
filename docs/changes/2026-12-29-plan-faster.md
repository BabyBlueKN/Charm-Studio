## Changelog

### "Split it for me" waits less for the list of parts (2026-12-29)

- Before the plan, rough places are tried smooth. That takes about half as long on a made-up figure of 60,000 triangles, with the same result: the model is searched through quicker, what changed is found by numbers instead of names, and the nearest old skin is found without going through all of it.
- How far the skin would move is looked for near the rough places only, and in all of the model just where nothing lies near. The rough places themselves are looked for once instead of again at each step.
- Finding the coloured parts goes over the borders of the colours with less work, and small specks are measured once instead of in each round. Same parts.
- "Split by colour" shows its proposal with less work: each colour's choice is read back once, not twice, the patches are looked up again only when something took another colour, and the preview copies its corners directly. Same colours, choices and preview.

## Test results

### The same plan in less time (2026-12-29)

- `packages/mesh/test/quickSearch.test.ts`: the tree over triangles is laid out as before, node by node, also for triangles of no size and all in one place; the nearest of many points is the one that going through all of them gives, also among equally near ones; the triangles that only one of two meshes has are the same as when told by names; the nearest skin that looks a given way is the same as when all of it is gone through, close together, far apart and where there is none.
- Old and new compared on the made-up figure: smoothing before the plan 19.8 and 9.5 s of processor time (two runs, much the same), coloured parts 1.2 and 1.4 s; the same places, distances, parts and colours. Large figures: not in this note, see the pull request.
- `packages/mesh/test/proposals.test.ts`: each colour is shown on exactly the triangles its choice reads back as, on a part as opened, one that was cut and one with repaired places.
- Split by colour, old and new program on 360 made-up cases (balls with strewn spots in six colours, three in four with faces of cuts or repaired places, with and without the sizes for parts): every choice, colour and count the same.
