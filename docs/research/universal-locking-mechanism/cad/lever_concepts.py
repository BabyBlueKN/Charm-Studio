"""LK-05: four ways to lock the stamp with a lever, drawn from above, open and shut. Writes figures/lever-concepts.png and data/lever-concepts.json.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/lever_concepts.py
A, B and D are plans only; C is the plan of latch.py. Frame as in parts.py: x = 0 is the stamp's edge, the cutter is at +x.
"""
import json
import math

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.patches import Circle, Polygon

from parts import HERE, P

INK, CUT, TAN, RED, GOLD, BLUE, GREY = "#1f2d3d", "#8fb8b1", "#f6dcb4", "#d9674e", "#e0a83a", "#5d9bd3", "#c9ced4"
L, S = P["latch"], P["swing"]
rad = math.radians


def rot(pts, a, o=(0, 0)):
    c, s = math.cos(rad(a)), math.sin(rad(a))
    return [(o[0] + x*c - y*s, o[1] + x*s + y*c) for x, y in pts]


def disc(o, r, n=40):
    return [(o[0] + r*math.cos(t), o[1] + r*math.sin(t)) for t in np.linspace(0, 2*math.pi, n, endpoint=False)]


def bar(l, half, back=0.0):
    return [(-back, -half), (l, -half), (l, half), (-back, half)]


NOSE = [(0, -2.5), (4, -2.5), (6.55, -1.6), (7.05, -1.1), (7.05, 1.1), (6.55, 1.6), (4, 2.5), (0, 2.5)]
O2 = (-4.4, 0.0)


def two_levers(t):
    """t = 0 shut .. 1 open. The thumb lever's pin runs in a slot in the bolt lever's tail; shut, the pin's arm stands square to the tail: dead point."""
    o1, r = (-9.4, -5.0), 5.0
    phi = 64*t
    pin = (o1[0] + r*math.sin(rad(phi)), o1[1] + r*math.cos(rad(phi)))
    turn = math.degrees(math.atan2(pin[1] - O2[1], pin[0] - O2[0])) % 360 - 180
    bolt = [("poly", rot(NOSE, turn, O2), RED), ("poly", disc(O2, 3.6), RED), ("poly", rot(bar(7.0, 1.9), turn + 180, O2), RED), ("slot", rot([(2.2, -.75), (5.9, -.75), (5.9, .75), (2.2, .75)], turn + 180, O2), "white")]
    thumb = [("poly", rot(bar(6.2, 1.5), 90 - phi, o1), GOLD), ("poly", rot(bar(6.8, 2.0), 300 - phi, o1), GOLD), ("poly", disc(o1, 2.9), GOLD), ("poly", disc(pin, .65), INK)]
    return bolt + thumb + [("poly", disc(o1, 1.6), GREY), ("poly", disc(O2, 2.0), GREY)], turn


def lever_bolt(t):
    """A thumb lever with a crank pin in a cross slot of a straight bolt."""
    o1, r = (-10.6, 0.0), 3.2
    a = 80*t
    pin = (o1[0] + r*math.cos(rad(a)), r*math.sin(rad(a)))
    x = pin[0] - o1[0] - r
    bolt = [("poly", [(x - 8.9, -4.0), (x - 5.9, -4.0), (x - 5.9, -2.0), (x + 2.05, -2.0), (x + 2.65, -1.4), (x + 2.65, 1.4), (x + 2.05, 2.0), (x - 5.9, 2.0), (x - 5.9, 4.6), (x - 8.9, 4.6)], RED),
            ("slot", [(x - 8.15, -1.2), (x - 6.65, -1.2), (x - 6.65, 4.0), (x - 8.15, 4.0)], "white")]
    guide = [("poly", [(-5.6, s*2.2), (-.5, s*2.2), (-.5, s*4.2), (-5.6, s*4.2)], GREY) for s in (1, -1)]
    thumb = [("poly", rot(bar(4.1, 1.3), a, o1), GOLD), ("poly", rot(bar(7.0, 2.0), 230 + a, o1), GOLD), ("poly", disc(o1, 2.9), GOLD), ("poly", disc(pin, .65), INK)]
    return guide + bolt + thumb + [("poly", disc(o1, 1.6), GREY)], x


def latch(t):
    a = L["swing"]*t
    c = 18.0
    edge = [(L["pivot"] - .3 - c + math.sqrt(c*c - y*y), y) for y in np.linspace(-7.5, 10.2, 30)]
    bridge = [(x - L["pivot"], y) for x, y in [(-7.4, 10.2), (-7.4, 2.25), (-4.6, 0), (-3, -5), (0.2, -7.5), *edge]]
    return [("poly", rot(NOSE, a, O2), RED), ("poly", disc(O2, 4.0), RED), ("poly", rot(bar(7.6, 2.2), a + 180, O2), RED), ("ghost", bridge, BLUE), ("poly", disc(O2, 2.3), BLUE)], a


def hook(t):
    c, r, w = S["pivotAt"], S["pivotAt"] - .35 + S["reach"], S["width"]/2
    a = 180 - 90*t
    house = [(1.75, -4.6), (7.4, -4.6), (8.6, -3.4), (8.6, 7.2), (7.4, 8.4), (1.75, 8.4)]
    return [("ghost", house, CUT), ("poly", rot(bar(r, w, back=4.1), a, (c, 0)), RED), ("poly", disc((c, 0), S["neck"]), GREY)], a


IDEAS = [
    ("A", "Two levers (your idea)", two_levers, 1,
     ["Works. Shut, the thumb lever stands square to the bolt lever,", "so a push on the bolt cannot turn it [C].", "But 2 pivots, a pin in a slot, and 2 layers stacked up:", "3 parts and a cover, more play, more to wash."]),
    ("B", "Lever pushes a straight bolt", lever_bolt, 1,
     ["Works on paper, also held at the dead point [C].", "But the bolt slides in a guide: plates 13, 17 and 24", "showed that slides bind or rattle. The thumb end", "gets too near the handle on small cutters."]),
    ("C", "Swing latch: one lever, two ends", latch, 1,
     ["Your thumb turns one end, the other end IS the bolt.", "1 moving part, 1 glued cover. Nothing slides.", "A push on the nose goes flat into cover or stamp,", "never round the pivot, so it cannot open it [C]."]),
    ("D", "Swing hook in the rim (note 19)", hook, 0,
     ["1 moving part and no glue, fits every outline [C].", "But it sits on the cutter, needs a 5 mm rim, and can", "come out if turned too far with no stamp in place."]),
]


def smallest(fn):
    """Smallest round stamp that takes it: inside the edge when open, 7.8 clear of the handle's middle always."""
    for d in np.arange(34, 80, .5):
        ok, r = True, d/2
        for t in np.linspace(0, 1, 21):
            for kind, pts, _ in fn(t)[0]:
                q = np.hypot(np.array([p[0] for p in pts]) + r, np.array([p[1] for p in pts]))
                ok &= q.min() >= 7.8 and (t < 1 or q.max() <= r + .05)
        if ok:
            return float(d)
    return None


def draw(ax, fn, t, title):
    big = [((r := 20)*math.cos(a) - 20, 20*math.sin(a)) for a in np.linspace(0, 2*math.pi, 200)]
    ring = lambda g: [((20 + g)*math.cos(a) - 20, (20 + g)*math.sin(a)) for a in np.linspace(0, 2*math.pi, 200)]
    ax.add_patch(Polygon(ring(2.35), fc=CUT, ec=INK, lw=.8))
    ax.add_patch(Polygon(ring(.35), fc="white", ec=INK, lw=.8))
    ax.add_patch(Polygon(big, fc=TAN, ec=INK, lw=.8))
    ax.add_patch(Circle((-20, 0), 7.5, fc="#ffffff", ec=INK, lw=.8, ls="--"))
    ax.text(-18.6, 0, "handle", ha="center", va="center", fontsize=8, color=INK)
    for kind, pts, col in fn(t)[0]:
        ax.add_patch(Polygon(pts, fc=col, ec=INK, lw=.9, alpha=.35 if kind == "ghost" else 1))
    ax.set(xlim=(-22, 10), ylim=(-13.5, 13.5), aspect="equal")
    ax.axis("off")
    ax.set_title(title, fontsize=11, color=INK, loc="left")


if __name__ == "__main__":
    mins = {k: smallest(fn) if on_stamp else None for k, _, fn, on_stamp, _ in IDEAS}
    place = json.loads((HERE/"data/latch-placement.json").read_text())
    res = dict(note="Calculated from plans on a round stamp; D from placement-swing.json. Nothing printed.", smallest_round_mm=mins, bolt_travel_mm=dict(A=L["reach"], B=round(-lever_bolt(1)[1], 2), C=L["reach"], D=S["reach"]),
               bolt_lever_turn_deg_A=round(two_levers(1)[1], 1), parts_per_lock=dict(A=3, B=3, C=2, D=1), note_A="cover not drawn, so its real smallest size is larger", C_fits=f'{place["two_latches"]} of {place["outlines"]}')
    (HERE/"data/lever-concepts.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    print(res)
    fig = plt.figure(figsize=(19, 12.4))
    for i, (k, name, fn, on_stamp, why) in enumerate(IDEAS):
        for j, (t, state) in enumerate(((1, "OPEN"), (0, "SHUT"))):
            draw(fig.add_axes([.01 + i*.247, .60 - j*.345, .235, .315]), fn, t, f"{k}  {state}, seen from the handle side")
        size = f"smallest round cutter: about {mins[k]:.0f} mm{' without its cover' if k == 'A' else ''} [C]" if on_stamp else "smallest round cutter: 40 mm or less [C]"
        col = "#2e7d4f" if k == "C" else INK
        fig.text(.012 + i*.247, .945, f"{k}  {name}", fontsize=14, weight="bold", color=col)
        if k == "C":
            fig.text(.165 + i*.247, .921, "RECOMMENDED", fontsize=11, weight="bold", color=col)
        fig.text(.012 + i*.247, .235, "\n".join([*why, size, f'parts for each lock: {res["parts_per_lock"][k]}, bolt goes out {res["bolt_travel_mm"][k]:.2f} mm']), fontsize=10.5, va="top", color=INK, linespacing=1.5)
    fig.text(.012, .975, "Four levers that lock the stamp into the cutter, on a 40 mm round stamp, all to the same scale", fontsize=16, weight="bold", color=INK)
    fig.text(.012, .045, "Red: what goes into the other part.  Gold: thumb lever.  Grey: fixed pivots and guides.  Blue: glued cover, drawn see-through.  Tan: stamp.  Green: cutter wall.   "
             "[C] = calculated. Nothing here has been printed yet.", fontsize=11, color=INK)
    fig.savefig(HERE/"figures/lever-concepts.png", dpi=95, facecolor="white")
