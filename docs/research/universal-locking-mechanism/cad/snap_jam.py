"""Why plate 8 binds when it is opened: the L-shaped leg with the push along the slide included, which snap.py's spring() left out.

Opening, the hill pushes back on the leg's free end and turns the leg outwards, into the hill; shutting, it turns it away.
    <CadQuery python> docs/research/universal-locking-mechanism/cad/snap_jam.py      writes data/snap-jam.json
"""
import json

from parts import HERE
from snap import B

E, MU = 2000, .35
R = B["bumpRadius"] + B["hillRadius"]
cy = B["hill"] + B["hillRadius"] - B["legOut"]          # height between the round centres, leg not bent
res = dict(note="Estimated: thin beams, friction 0.35. Plate 8 itself was only tried by hand.")
for kind, t in (("A", B["leg"]), ("B", B["leg"] + .15)):
    b = B["depth"] - .1 - B["bumpRadius"] - t/2
    a = B["legOut"] - t/2 - B["nose"]/2
    i = B["legHeight"]*t**3/12
    side, along = (b**3/3 + a*b*b)/(E*i), a*a*b/(2*E*i)          # movement of the bump sideways per newton sideways, and per newton along the slide
    out = dict(jams_when_push_ratio_above=round(side/along, 2))
    top = B["legOut"] + B["bumpRadius"] - B["hill"]
    for way, sign in (("open", -1), ("shut", 1)):
        worst, jam = 0, None
        for k in range(8, 51):
            u = k*top/50
            c = min(1, (cy + u)/R)
            s = (1 - c*c)**.5/c
            ratio = (s + MU)/(1 - MU*s)
            stiff = side + sign*along*ratio
            if stiff <= 0:
                jam = round(u, 2)
            else:
                worst = max(worst, 2*u/stiff*ratio)
        out[way] = dict(jams=jam is not None, jams_until_bend_mm=jam, push_ratio_at_start=round((lambda s: (s + MU)/(1 - MU*s))((1 - ((cy + .08)/R)**2)**.5/((cy + .08)/R)), 2), push_N=None if jam else round(worst, 1))
    res[kind] = out
print(json.dumps(res, indent=1))
(HERE/"data/snap-jam.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
