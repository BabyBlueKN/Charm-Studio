"""Weighted decision matrix: scores 1 (poor) to 5 (very good), judged by the author, not measured. Prints the table and
checks how far the ranking depends on the weights and on the scores. Writes data/matrix.json.

    python docs/research/universal-locking-mechanism/scripts/score.py
"""
import json
import random
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
CRITERIA = [("Reliability", 20), ("Printability", 15), ("Tolerance", 15), ("Non-interference", 15), ("Operation", 10), ("Compactness", 8), ("Universality", 7), ("Serviceability", 5), ("Cleanability", 3), ("Print cost", 2)]
# order of scores: reliability, printability, tolerance, non-interference, operation, compactness, universality, serviceability, cleanability, cost
CONCEPTS = {
    "0 DuoLock as it is now (R23.5)":            [2, 1, 1, 3, 3, 2, 2, 3, 2, 1],
    "1 Rotating lever, new jaw and pivot":       [4, 4, 3, 3, 4, 2, 2, 5, 3, 3],
    "2 One-piece click, spring in the lip":      [3, 5, 4, 1, 4, 5, 5, 2, 4, 5],
    "3 Sliding retention clip, loose":           [3, 4, 3, 3, 3, 3, 3, 5, 4, 4],
    "4 Quarter-turn cam":                        [3, 3, 3, 4, 3, 3, 3, 4, 2, 3],
    "5 Over-centre latch":                       [2, 2, 2, 2, 3, 1, 2, 3, 2, 2],
    "6 External spring clip":                    [3, 4, 4, 3, 3, 2, 3, 5, 4, 4],
    "7 Flat bolt in the rim":                    [3, 4, 3, 5, 4, 5, 4, 4, 3, 4],
    "8 Hook and detent on the stamp":            [2, 3, 3, 3, 4, 3, 3, 2, 4, 4],
    "9 Click as a replaceable insert":           [3, 4, 3, 1, 4, 4, 4, 4, 3, 4],
    "10 Bayonet":                                [3, 4, 3, 3, 2, 4, 1, 3, 4, 5],
    "11 Friction fit":                           [1, 5, 1, 2, 4, 5, 4, 1, 5, 5],
    "12 Bridge clip over the back":              [3, 4, 4, 3, 2, 1, 2, 5, 4, 3],
    "13 Magnets":                                [4, 3, 4, 4, 5, 3, 4, 2, 4, 2],
    "14 Rubber band or silicone ring":           [2, 5, 5, 3, 2, 3, 4, 5, 3, 5],
    "15 Pin through the handle's hole":          [3, 4, 4, 3, 2, 1, 1, 5, 4, 4],
    "16 No lock":                                [2, 5, 5, 5, 5, 5, 5, 5, 5, 5],
}
W = [w for _, w in CRITERIA]
total = lambda s, w=W: sum(a*b for a, b in zip(s, w))/sum(w)/5*100
rank = sorted(CONCEPTS, key=lambda k: -total(CONCEPTS[k]))
# Owner, 16 December 2026: the lock may never be in the way of the stamp going through the cutter. An open (or removed) lock
# must leave the bore completely free. These cannot: something always stands in the stamp's path, or the stamp carries it through.
BLOCKS = {"2 One-piece click, spring in the lip", "9 Click as a replaceable insert", "8 Hook and detent on the stamp", "10 Bayonet", "11 Friction fit"}
NOT_A_LOCK = {"16 No lock"}
locks = [k for k in rank if k not in NOT_A_LOCK | BLOCKS]
random.seed(1)
N = 20000
first, top3 = {k: 0 for k in locks}, {k: 0 for k in locks}
for _ in range(N):
    w = [x*random.uniform(.5, 1.5) for x in W]
    s = {k: total([min(5, max(1, v + random.choice((-1, 0, 0, 1)))) for v in CONCEPTS[k]], w) for k in locks}
    o = sorted(locks, key=lambda k: -s[k])
    first[o[0]] += 1
    for k in o[:3]:
        top3[k] += 1
alt = {"even weights": [10]*10, "reliability doubled": [40, *W[1:]], "serviceability tripled": [*W[:7], 15, *W[8:]], "printability and tolerance halved": [20, 7.5, 7.5, *W[3:]]}
out = dict(note="Scores are the author's judgement on a scale of 1 to 5. Totals are out of 100. Nothing is measured.", weights=dict(CRITERIA),
           ranking=[dict(concept=k, leaves_bore_free=k not in BLOCKS, scores=CONCEPTS[k], total=round(total(CONCEPTS[k]), 1), first_pct=None if k not in locks else round(100*first[k]/N), top3_pct=None if k not in locks else round(100*top3[k]/N)) for k in rank],
           sensitivity="20,000 draws: every weight times 0.5 to 1.5, every score unchanged (half the time) or one up or down",
           other_weights={n: [[k, round(total(CONCEPTS[k], w), 1)] for k in sorted(locks, key=lambda k: -total(CONCEPTS[k], w))[:4]] for n, w in alt.items()})
(HERE/"data/matrix.json").write_text(json.dumps(out, indent=2) + "\n", newline="\n")
for r in out["ranking"]:
    print("|", r["concept"], "|", "yes" if r["leaves_bore_free"] else "**no**", "|", " | ".join(map(str, r["scores"])), f"| **{r['total']}** | {r['first_pct']} | {r['top3_pct']} |")
for n, v in out["other_weights"].items():
    print(n, v)
