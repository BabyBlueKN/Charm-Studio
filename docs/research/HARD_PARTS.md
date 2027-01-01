# Which parts of a plan come out badly, told before the cut

Thu, Dec 31, 2026. The owner asked for an automatic split that does not need hours of repair by hand. The plan now names the parts that are likely to come out rough, so that they can be left on.

## How it was tested
Six private figures had been planned by Split it for me and cut whole on December 30, 80 parts in all. Each finished part was judged by eye from four sides, together with the places in sight that were measured on the figure put together. The verdicts were written down before any limit was chosen, but by the same person who had already seen the first numbers, so this is no blind test: 26 parts need a hand, 25 have small flaws, 29 are good. Each sign was then worked out from the plan alone.

"Order" is the chance that a bad part scores higher than a good one: 0.5 is a guess, 1 is always. The limit of each sign is the one that does best when a false alarm counts twice as much as a hit.

| Sign | Order | Bad parts found, of 26 | Missed | Good parts marked, of 29 | Small flaws marked, of 25 | Kept |
|---|---|---|---|---|---|---|
| Skin that catches, whichever way the part comes off | 0.76 | 15 | 11 | 1 | 4 | yes |
| Long edge for its size | 0.74 | 14 | 12 | 1 | 5 | no |
| Ragged line, furthest tooth | 0.74 | 9 | 17 | 1 | 6 | no |
| Ragged line, share of the edge | 0.49 | 1 | 25 | 1 | 1 | no |
| Touches many parts | 0.70 | 8 | 18 | 1 | 6 | no |
| Edge through skin of one color | 0.69 | 15 | 11 | 7 | 14 | no |
| Thin wall just outside the edge | 0.59 | 6 | 20 | 1 | 1 | no |
| Thin wall just inside the edge | 0.42 | 1 | 25 | 0 | 0 | no |
| Narrow part | 0.28 | 2 | 24 | 1 | 0 | no |
| Small part | 0.20 | 0 | 26 | 1 | 0 | no |

- **Narrow and small work the wrong way round:** eyes, earrings and brooches are the smallest parts and came out best. "Go over the parts" still tells of parts that are too thin to print.
- **Long edge** finds two more bad parts beside the first sign, but also marks nearly every face, and faces are what a person wants cut off.
- **The limit was chosen on these six figures.** With each figure judged by a limit from the other five, it is 14 found and 2 good parts marked. A seventh model, a toy turtle with ten parts, gets no mark.
- **A mouth is often marked.** Of five, one came out bad, two had small flaws and one was good. One was not marked.

## What it does not find
Eleven of the 26: five flowers whose filling shows behind the petals, two heads of hair, a face, a pair of arms, a hair band and an overskirt. The flowers come from how the cut is made, not from the plan; for the others no sign was found that does not mark good parts as well. No mark is therefore no promise.

## How it is worked out
`packages/mesh/src/hardParts.ts`. The skin is looked at along 80 ways, in columns of 1 % of the longest side of the model. In each column the part gets what lies above one height; what is then on the wrong side catches. The least over all ways, as a share of the skin of the part, is the sign. From 11 % on the part is marked. An even choice of at most 40,000 triangles is looked at, about 2 s for a figure once and about 0.3 s for each change of the plan, in the background. Nothing was printed for this.

## In the plan
![A made-up doll with a sash that hooks: the plan names it before the cut, after it was left on, and in the dark theme](../images/hard-parts-doll.png)
