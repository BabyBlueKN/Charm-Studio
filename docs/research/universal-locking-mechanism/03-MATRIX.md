# Weighted decision matrix

Deliverable 5. Made by `scripts/score.py`; numbers in [data/matrix.json](data/matrix.json). Scores run from 1 (poor) to 5 (very good). **They are one engineer's judgement from the tables in [02](02-ALTERNATIVES.md), not measurements.** Weights are the brief's. Totals are out of 100.

| Idea | Reliab. 20 | Print. 15 | Toler. 15 | Not in way 15 | Easy 10 | Compact 8 | Univ. 7 | Service 5 | Clean 3 | Cost 2 | **Total** | Came first % | In top 3 % |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| 16 No lock | 2 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | **88.0** | — | — |
| 2 One-piece click, spring in the lip | 3 | 5 | 4 | 4 | 5 | 5 | 5 | 2 | 4 | 5 | **82.4** | 54 | 91 |
| 7 Captive slide | 4 | 4 | 4 | 4 | 4 | 3 | 3 | 4 | 3 | 4 | **76.4** | 22 | 69 |
| 13 Magnets | 4 | 3 | 4 | 4 | 5 | 3 | 4 | 2 | 4 | 2 | **74.6** | 11 | 52 |
| 9 Click as a replaceable insert | 3 | 4 | 3 | 4 | 5 | 4 | 4 | 4 | 3 | 4 | **74.4** | 10 | 51 |
| 14 Rubber band or silicone ring | 2 | 5 | 5 | 3 | 2 | 3 | 4 | 5 | 3 | 5 | **70.2** | 1 | 14 |
| 6 External spring clip | 3 | 4 | 4 | 3 | 3 | 2 | 3 | 5 | 4 | 4 | **67.4** | 1 | 10 |
| 3 Sliding retention clip, loose | 3 | 4 | 3 | 3 | 3 | 3 | 3 | 5 | 4 | 4 | **66.0** | 0 | 6 |
| 4 Quarter-turn cam | 3 | 3 | 3 | 4 | 3 | 3 | 3 | 4 | 2 | 3 | **63.4** | 0 | 3 |
| 12 Bridge clip over the back | 3 | 4 | 4 | 3 | 2 | 1 | 2 | 5 | 4 | 3 | **62.0** | 0 | 2 |
| 10 Bayonet | 3 | 4 | 3 | 3 | 2 | 4 | 1 | 3 | 4 | 5 | **61.2** | 0 | 1 |
| 15 Pin through the handle's hole | 3 | 4 | 4 | 3 | 2 | 1 | 1 | 5 | 4 | 4 | **61.0** | 0 | 1 |
| 8 Hook and detent on the stamp | 2 | 3 | 3 | 3 | 4 | 3 | 3 | 2 | 4 | 4 | **58.0** | 0 | 0 |
| 1 Rotating latch, improved (baseline) | 3 | 3 | 3 | 3 | 3 | 2 | 2 | 4 | 2 | 2 | **57.0** | 0 | 0 |
| 11 Friction fit | 1 | 5 | 1 | 2 | 4 | 5 | 4 | 1 | 5 | 5 | **55.6** | 0 | 0 |
| 5 Over-centre latch | 2 | 2 | 2 | 2 | 3 | 1 | 2 | 3 | 2 | 2 | **41.4** | 0 | 0 |
| 0 DuoLock as it is now (R23.5) | 2 | 1 | 1 | 3 | 3 | 2 | 2 | 3 | 2 | 1 | **39.6** | 0 | 0 |

The last two columns come from 20,000 draws: every weight multiplied by 0.5 to 1.5, and half of the scores moved one point up or down.

## Reading it

- **"No lock" scores highest, and that is worth taking seriously.** Seven of the ten criteria measure what a lock costs; having none costs nothing. But it does not do the one job asked for, holding the two together. So it is not a finalist: it stays the **default**, and each lock must be worth more than it costs.
- **The one-piece click is the best real lock in 54 % of the draws and in the top three in 91 %.** It also comes first with even weights, with reliability counted double, with serviceability counted triple, and with printing and tolerance counted half.
- **Its weak spot is service: 2 out of 5.** A broken spring means a new cutter.
- **Second is the captive slide.** It is the only finalist that holds by shape and not by a spring.
- **Third place is a tie:** magnets 74.6, replaceable click insert 74.4. The gap means nothing at this accuracy. The insert goes through and the magnets do not, for a reason outside the matrix: magnets need buying and gluing, and one that comes loose near small children can do real harm. If you would accept magnets, they are a fair alternative.
- **The present type of lock, improved, scores 57.0**, against 39.6 as it is. The improvements are worth making only if the rotating lever is wanted for itself. Even then it ranks below a rubber band (70.2).

## Why the main scores are what they are

| Idea | Reason |
|---|---|
| Click: reliability 3 | Low load and rests relaxed, but untested, and a click handle lost its test here in December |
| Click: tolerance 4 | ±0.2 mm changes the push by about a third and not the function **[C]** |
| Slide: reliability 4 | Shape holds the stamp: the bolt's nose would take about 70 N **[E]**. Its side arms are the weak part |
| Slide: universality 3 | Three places on 74 of 84 outlines. The wide ear needs a straighter stretch of edge **[C]** |
| Insert: tolerance 3 | Adds a rail fit of 0.15 mm a side |
| Improved latch: tolerance 3 | Wider gaps and fewer parts, but still four fits in a row |
| Friction fit: reliability 1 | Three squeeze joints for the handle have already worn loose ([owner's test](../v7/DURABILITY.md)) |
| Bayonet: universality 1 | The stamp can only turn in a round cutter |

## Should the weights change?

Two suggestions; neither changes the order. **Reliability at 20 is low** for a part nobody can mend, so it was also tried at 40. **"Holds the stamp" should be a pass or fail gate before scoring,** not a criterion: that would remove "no lock" and the friction fit from the list at the start.
