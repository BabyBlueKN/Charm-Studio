"""Plate 29: plate 27's slide (cart7.py, cap7.py) optimised, after the owner turned down the swing latch (22 December 2026). Straight rim only. mm.

The parts, the bolt, the closed glued cover and the solid 2.2 cap stay as they were. What changes:
- the click spring is pressed only while the button passes the two hills beside its notches; between them the button's side is hollowed, so it runs free;
- in both notches the spring still presses a little (bump - gap - click), so the click does not depend on the exact gap and nothing rattles;
- the cover is 0.35 lower, the cap has grooves instead of ribs, the end walls are thinner (they no longer hold a snap);
- two wells in the pocket's floor, under the cover's short walls, take the glue.

`old` and `new` are the two versions side by side: old.s, old.c are cart7 and cap7; new.s, new.c the same modules with plate 29's values and shapes.
"""
import importlib.util
import sys
from pathlib import Path
from types import SimpleNamespace

import cadquery as cq

from parts import P, V, box, slab


def load(slide, cap):
    """cart7.py and cap7.py run once more with other values from params.json."""
    keep, mods = {k: P[k] for k in ("cartridge7", "cap7")}, {k: sys.modules.get(k) for k in ("cart7", "cap7")}
    P["cartridge7"], P["cap7"] = P[slide], P[cap]
    try:
        out = []
        for name in ("cart7", "cap7"):
            spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(f"{name}.py"))
            m = importlib.util.module_from_spec(spec)
            sys.modules[name] = m
            spec.loader.exec_module(m)
            out.append(m)
    finally:
        P.update(keep)
        for k, m in mods.items():
            if m is None:
                sys.modules.pop(k, None)
            else:
                sys.modules[k] = m
    return SimpleNamespace(s=out[0], c=out[1])


old, new = load("cartridge7", "cap7"), load("cartridge8", "cap8")
S, C = new.s, new.c
K, KC = S.K, C.K
HILL = K["hillTop"]


def notch_cut(u):
    """The notch is exactly `click` deep; the bump reaches a little further, so it stays pressed. The inner side of its hill slopes into the hollow."""
    d = K["click"]
    return slab([(S.FL1 + .01, u - .45), (S.FL1 - d, u - .04), (S.FL1 - d, u + .04), (S.FL1 + .01, u + .45)], S.ZB - 1, S.HOLD + 1)


def hollow():
    """Between the hills, only as high as the spring, so that the flange above it stays whole."""
    r, a = K["relief"], S.U_OPEN - .45 - HILL
    return slab([(S.FL1 + .01, -a), (S.FL1 - r, -a + .5), (S.FL1 - r, a - .5), (S.FL1 + .01, a)], S.ZB - 1, S.ARM_TOP + .1)


_button, _cuts = S.button, S.cuts
S.notch_cut = notch_cut


def slide_button(s=S.Y_SHUT):
    return _button(0).cut(hollow()).clean().translate(V(0, s, 0))


def wells():
    w, x = K["wellWide"], (S.CX0 + S.CX1)/2
    return [box(x - K["wellLong"]/2, x + K["wellLong"]/2, y - w/2, y + w/2, S.ZF - K["wellDeep"], S.ZF + .01) for y in ((S.CY0 + S.A0)/2, (S.CY1 + S.B0)/2)]


def cap(s=S.Y_SHUT):
    c = cq.Workplane("XY").box(C.X1 - C.X0, 2*C.HL, KC["capThick"], centered=False).edges("|Z").fillet(1.2).edges(">Z").fillet(.4).val().translate(V(C.X0, -C.HL, C.Z0))
    w, d = KC["grooveWide"]/2, KC["groove"]
    for y in (-3.3, 0, 3.3):          # three V-sided grooves across the slide, for the thumb
        c = c.cut(cq.Workplane("YZ", origin=(-5, 0, 0)).polyline([(y - w, C.Z1 + .01), (y - w + d, C.Z1 - d), (y + w - d + .01, C.Z1 - d), (y + w, C.Z1 + .01)]).close().extrude(40).val())
    g = KC["holeGap"]
    c = c.cut(box(C.XG - C.HP - g, C.XG + C.HP + g, S.BACK - g, S.FRONT + g, C.Z0 - 1, C.Z0 + KC["socket"]))
    return c.clean().translate(V(0, s, 0))


S.button = slide_button
S.cuts = lambda: [*_cuts(), *wells()]
C.cap = cap


def click(m, peak, rest=0.0, E=2000.0, mu=.35):
    """Estimated: the spring as a beam held at both ends. peak and rest: how far it is bent on the hill and in the notch."""
    k = m.s
    L, t, h = k.Y1 - k.Y0, k.K["beam"], k.ARM_TOP - k.ZF
    stiff = 192*E*(h*t**3/12)/L**3
    return dict(bent_on_the_hill_mm=round(peak, 2), bent_at_rest_mm=round(rest, 2), strain_pct=round(24*peak*(t/2)/L**2*100, 2), push_N=round(stiff*peak*((1 + mu)/(1 - mu) + mu), 1), drag_on_the_hill_N=round(stiff*peak*mu, 2))
