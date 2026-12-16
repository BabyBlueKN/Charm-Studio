# Weighted decision matrix

> **Later the same day:** the owner found the flat bolt very hard to open and too near the blade, so its 4 for "easy" was too kind. The [thumb bolt](10-THUMB_BOLT.md) replaces it and is **not scored here**: it should gain on easy and reliable, and lose on compact and not in the way. Test plate 4 will say more than new guesses.

Deliverable 5. Made by `scripts/score.py`; numbers in [data/matrix.json](data/matrix.json). Scores run from 1 (poor) to 5 (very good). **They are one engineer's judgement from the tables in [02](02-ALTERNATIVES.md), not measurements.** Weights are the brief's. Totals are out of 100.

**First a gate, then the scores.** An idea that does not leave the cutter's opening free when the lock is open is out, whatever it scores.

| Idea | Opening free | Reliab. 20 | Print. 15 | Toler. 15 | Not in way 15 | Easy 10 | Compact 8 | Univ. 7 | Service 5 | Clean 3 | Cost 2 | **Total** | Came first % | In top 3 % |
|---|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| 16 No lock | yes | 2 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | **88.0** | — | — |
| 7 Flat bolt in the rim | yes | 3 | 4 | 3 | 5 | 4 | 5 | 5 | 4 | 3 | 4 | **78.4** | 55 | 90 |
| 13 Magnets | yes | 4 | 3 | 4 | 4 | 5 | 3 | 4 | 2 | 4 | 2 | **74.6** | 29 | 77 |
| 2 One-piece click, spring in the lip | **no** | 3 | 5 | 4 | 1 | 4 | 5 | 5 | 2 | 4 | 5 | **71.4** | — | — |
| 14 Rubber band or silicone ring | yes | 2 | 5 | 5 | 3 | 2 | 3 | 4 | 5 | 3 | 5 | **70.2** | 5 | 36 |
| 1 Rotating lever, new jaw and pivot | yes | 4 | 4 | 3 | 3 | 4 | 2 | 2 | 5 | 3 | 3 | **68.0** | 5 | 31 |
| 6 External spring clip | yes | 3 | 4 | 4 | 3 | 3 | 2 | 3 | 5 | 4 | 4 | **67.4** | 3 | 27 |
| 3 Sliding retention clip, loose | yes | 3 | 4 | 3 | 3 | 3 | 3 | 3 | 5 | 4 | 4 | **66.0** | 2 | 19 |
| 4 Quarter-turn cam | yes | 3 | 3 | 3 | 4 | 3 | 3 | 3 | 4 | 2 | 3 | **63.4** | 1 | 10 |
| 9 Click as a replaceable insert | **no** | 3 | 4 | 3 | 1 | 4 | 4 | 4 | 4 | 3 | 4 | **63.4** | — | — |
| 12 Bridge clip over the back | yes | 3 | 4 | 4 | 3 | 2 | 1 | 2 | 5 | 4 | 3 | **62.0** | 0 | 6 |
| 10 Bayonet | **no** | 3 | 4 | 3 | 3 | 2 | 4 | 1 | 3 | 4 | 5 | **61.2** | — | — |
| 15 Pin through the handle's hole | yes | 3 | 4 | 4 | 3 | 2 | 1 | 1 | 5 | 4 | 4 | **61.0** | 0 | 5 |
| 8 Hook and detent on the stamp | **no** | 2 | 3 | 3 | 3 | 4 | 3 | 3 | 2 | 4 | 4 | **58.0** | — | — |
| 11 Friction fit | **no** | 1 | 5 | 1 | 2 | 4 | 5 | 4 | 1 | 5 | 5 | **55.6** | — | — |
| 5 Over-centre latch | yes | 2 | 2 | 2 | 2 | 3 | 1 | 2 | 3 | 2 | 2 | **41.4** | 0 | 0 |
| 0 DuoLock as it is now (R23.5) | yes | 2 | 1 | 1 | 3 | 3 | 2 | 2 | 3 | 2 | 1 | **39.6** | 0 | 0 |

The last two columns come from 20,000 draws among the ideas that pass the gate: every weight multiplied by 0.5 to 1.5, and half of the scores moved one point up or down.

## Reading it

- **The flat bolt comes first among the real locks with 78.4.** It was redrawn after the owner's remarks ([09](09-FLAT_BOLT.md)): hidden in the rim, level with it on straight edges, and behind the rim's edge when open.
- **The lever gets 68.0.** It loses points for size and for small shapes, not for holding: it grips by shape in both directions, where a firm push opens the bolt (about 13 N for three **[E]**). It also needs the fewest changes to the program.
- The present lock has 39.6.
- **Magnets** need buying and gluing, and one that comes loose near small children can do real harm. Not recommended.
- **Scores are judgement.** Two small test plates will say more than this table.
- **"No lock" scores highest** because seven of the ten criteria measure what a lock costs. It stays the default.

## Why the main scores are what they are

| Idea | Reason |
|---|---|
| Lever: reliability 4 | Held by shape, thick post, jaw rests relaxed. Not 5: glue and an untested click |
| Lever: tolerance 3 | 0.20 of room at the pivot, but the click's strength still depends on a 0.25 overlap |
| Lever: universality 2 | 73 of 84 outlines, as now **[C]** |
| Lever: service 5 | Lifts out without a tool; a spare weighs 0.6 g |
| Bolt: reliability 3 | The 45° flanks wedge it open under a firm push, and its click depends on a tenth of a millimetre. Not printed |
| Bolt: not in the way 5, compact 5 | Opening free, nothing above the rim, 0 to 2.2 past a 5 mm rim **[C]** |
| Bolt: universality 5 | All 84 outlines, and stamps can share a cutter **[C]** |
| Click and insert: not in the way 1 | Their bumps always stand in the stamp's path. Was 4, wrongly |
| Friction fit: reliability 1 | Three squeeze joints for the handle have already worn loose ([owner's test](../v7/DURABILITY.md)) |

Other weights (all equal; reliability double; service triple; printing and tolerance half) are in `data/matrix.json`.
