# The test set of the automatic split

Made-up figures and objects, each with the parts a person would want, and a script that runs "Split it for me" on all of them and counts what came of it. It is a measurement: a bad score fails nothing, only a run that breaks does.

    node tools/split-set.mjs run                 # all of them: about three minutes each
    node tools/split-set.mjs run 2/6             # a share
    node tools/split-set.mjs run cat,cape        # these
    node tools/split-set.mjs table               # the table of what is there
    gh workflow run split-set.yml --ref <branch> # on GitHub, on eight machines; the table is in the summary of the run

On GitHub it runs by itself when a pull request changes what decides the parts, or the set (the list is in `.github/workflows/split-set.yml`).

The results of a run on GitHub are kept for 14 days (`gh run download <run>`): for each figure its numbers, and in `<figure>.parts.json` the finished parts where the figure stands, `skin` and `cut` faces apart, to draw them from all sides. Here that takes `SPLIT_SET_MESHES=1`.

To measure another branch before it goes in: make `claude/split-set-try-<name>` from this set, merge that branch into it and push. The run starts by itself, no pull request is needed.

## What is in it

`packages/mesh/test/figures.ts`, built from the simple solids of `solids.ts`. Every figure says what it is there for (`tries`). Colors run a little over their borders and have some shade, as in files made by a computer. No model of anybody, no known character.

For each figure: `parts`, what a person wants, with the place of the seam in words, and `flat` where the part needs a flat side; `either`, what is right as well, whether it is cut off or not. Everything else is the body.

## Rules

- **Write the parts down before the split is run on a new figure.** Change them later only when the figure itself was made wrong, and say so in the commit. Never to suit a result.
- **Eight figures are kept aside** (`aside`). Do not look at their results to choose a rule or a number. Report them apart.
- No rule of the splitter may name or fit one figure only.
- The table does not replace looking: judge by pictures from all sides as well. Nothing here is proven in print.

## The columns

| Column | What it says |
|---|---|
| Right | The part has at least 85 % of the skin that was wanted, and at least 80 % of its skin is that. |
| Missing | Wanted, and no finished part is it. |
| Too many | A finished part that is none of the wanted ones and not the body. |
| Seam off | 95 in 100 of the seam lie within this far of where it belongs, and the other way round. The middle and the worst of the right parts. About 0.5 mm is the size of the triangles. |
| Tapered | The cut runs inward from the seam, leaning by 3 degrees or more, to a flat floor. The notes name the parts that were cut flat through the seam. |
| Flat side | Of the right parts that need one: so many can lie on a flat side of at least 15 % of what they cover. |
| Closed | Parts without an open edge, the body too. |
| No support | Parts that need less than 10 mm3 of support as the app would lay them; an estimate, the body too. |

The measures are in `packages/mesh/test/splitScore.ts` (`SCORE`), and its test shows what each tells apart.
