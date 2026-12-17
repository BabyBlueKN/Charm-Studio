"""The lock module: a slider printed already in place inside a small frame, and the frame pops into an opening in the cutter's rim.

Drawn in the module's own print position: x as in parts.py (out of the cookie), w = 0 on the bed = the blade side, w grows towards the hand.
`seat()` turns a part over into the cutter's frame, where the hand's side of the module is level with the pressing face, z = 0.
Slider (one piece): nose as on plates 5 to 8, neck split around a fixed spine, body, button. The spine has a ridge along both sides and the slider a matching
groove, so the slider can only move in and out. Frame: spine, front bar, rear wall, two corner blocks, two hairpin springs.
Spring: from the corner block forward, round a turn, and back to a bump. The turn is placed so that the push along the slide hardly turns the spring (see `spring`).
The sides slope by 25 degrees, so the springs also press the slider down against the spine and take up the play when shut.
"""
import cadquery as cq
import numpy as np

from parts import GAP, P, V, box, slab
from thumb import prism

B = {**P["thumb"], **P["module"]}
TRAVEL, ZB = B["travel"], B["bladeFace"]
PRINTED = TRAVEL          # the slider is printed open
D, SL, W0, RAMP = B["click"], B["slant"], B["wing"], B["ramp"]
FACE, T = B["springFace"], B["spring"]


def lay(**change):
    """Places along the slide, from the front of the frame to its back."""
    p = {**B, **change}
    r, d = p["ramp"], p["click"]
    xf = p["front"] + p["frontBar"] + .05                                     # the body's front, shut
    xc = xf + .4/r                                                            # its wide part begins here ...
    xb = xc + TRAVEL - .1 - d/r - .25*(1 + r*r)**.5/r                         # the bump: printed 0.25 clear of the wide part
    xr = xb - .1 - d/r + p["lean"]                                            # ... and ends here
    xe = xr + .4/r
    back = xe + TRAVEL + .25
    return xf, xc, xb, xr, xe, back, back + p["rearWall"], p["front"] + p["turn"]


XF, XC, XB, XR, XE, BACK, XM, TURN = lay()          # XM: outer end of the module
X1 = XM + .12 + B["rimWall"]


def both(half):
    return half.fuse(half.mirror("XZ"))


def lean(s):
    """Slopes a part's +y side inwards as it rises."""
    return s.transformGeometry(cq.Matrix([[1, 0, 0, 0], [0, 1, -SL, 0], [0, 0, 1, 0]]))


def spine_section(g, top):
    a, r, c = B["spine"], B["ridge"], .8
    s = [(a + g + .2*(g > 0), -.01 if g else 0), (a + g, .2), (a + g, c - r - g*(2**.5 - 1)), (a + r + g*2**.5, c), (a + g, c + r + g*(2**.5 - 1)), (a + g, top)]
    return s + [(-y, w) for y, w in reversed(s)]


def spine(g=0.0, top=2.6):
    x = B["front"] + B["frontBar"] - .1 - g*1.5
    p = prism("YZ", spine_section(g, top), x, BACK + .3 + 9*(g > 0))
    n = .25 + g
    return p.intersect(slab([(x, -n), (x + 1.6, -2.2), (40, -2.2), (40, 2.2), (x + 1.6, 2.2), (x, n)], -1, 9))


def slider(gap=B["gap"], marks=0, bumps=True):
    """Shut. `gap`: between slider and spine."""
    h, k, b, n = B["noseHeight"], B["nose"]/2, B["noseBevel"], B["neck"]/2
    tip = GAP - B["reach"]
    nose = prism("XZ", [(.2, 0), (tip + b, 0), (tip, b), (tip, h - b), (tip + b, h), (.2, h)], -k, k).intersect(slab([(.2, -k), (tip + b, -k), (tip, -k + b), (tip, k - b), (tip + b, k), (.2, k)], -1, 9))
    s = nose.fuse(box(.1, XF + .5, -n, n, 0, h))
    d = .4 if bumps else .8          # the wide part that rides over the bumps
    wing = lean(slab([(XF, 0), (XF, W0 - .4), (XC, W0), (XR, W0), (XE, W0 - .4), (XE, 0)], 0, ZB + .31))
    if not bumps:
        wing = lean(slab([(XF, 0), (XF, W0 - d), (XE, W0 - d), (XE, 0)], 0, ZB + .31))
    wing = wing.intersect(box(-9, 40, 0, 9, -1, 9))
    s = s.fuse(both(wing))
    f, lo, hi, y = B["flare"], ZB + .3, ZB + 2.0, B["buttonBase"]/2
    mk = lambda e, w: cq.Workplane("XY", origin=((XF + XE)/2, 0, w)).rect(XE - XF + 2*e, 2*(y + e))
    cone = mk(0, lo - .01).workplane(offset=f).rect(XE - XF + 2*f, 2*(y + f)).loft(combine=True).val()
    cap = cone.fuse(mk(f, lo + f - .02).extrude(hi - lo - f + .02).edges("|Z").fillet(.8).val())
    s = s.fuse(cap)
    for i in range(3):
        c = (XF + XE)/2 + 1.6*(i - 1)
        s = s.cut(prism("XZ", [(c - .5, hi + .01), (c, hi - .5), (c + .5, hi + .01)], -3.4, 3.4))
    s = s.cut(spine(gap, 2.6 + .32).translate(V(-TRAVEL, 0, 0)))
    for i in range(marks):
        s = s.cut(cq.Solid.makeCylinder(.45, .5, V((XF + XE)/2 + 1.1*(i - (marks - 1)/2), 3.9, hi - .4)))
    return s.clean()


def frame():
    x0, w1, H = B["front"], B["noseHeight"] + .31, ZB
    n = B["neck"]/2 + .25
    y2 = FACE + T + B["turnGap"]          # inner side of the outer leg
    y3 = y2 + T
    bar = box(x0, XF - .05, -4.2, 4.2, 0, H).cut(box(-1, 20, -n, n, -1, w1))
    bar = bar.cut(*[prism("XZ", [(x0 - 1, -1), (x0 + .8, -1), (x0 + .8, 0), (x0, .8), (x0 - 1, .8)], a, b) for a, b in ((-9, 9),)])          # rests on a sloping ledge in the cutter
    rear = prism("XZ", [(BACK, 0), (XM, 0), (XM, H - .6), (XM - .4, H), (BACK, H)], -y3, y3)          # the sloping edge lets it tilt in
    rim = T + B["turnGap"]/2
    cx = TURN + rim
    tongue = box(XM - .1, XM + .5, y3 - 3, y3 - .2, 0, 1.95).intersect(prism("XZ", [(XM - .1, 0), (XM, 0), (XM + .5, .5), (XM + .5, 1.95), (XM - .1, 1.95)], 0, 20))
    half = tongue.fuse(box(cx, BACK + .1, y2, y3, 0, H), box(cx, XB + .9, FACE, FACE + T, 0, H))
    ym = FACE + T + B["turnGap"]/2
    ring = cq.Solid.makeCylinder(rim, H, V(cx, ym, 0)).cut(cq.Solid.makeCylinder(B["turnGap"]/2, H, V(cx, ym, 0))).intersect(box(-9, cx, 0, 20, -1, 9))
    q, e = .1, W0 - D          # the bump: its tip stands `click` inside the slider's widest line
    bump = lean(slab([(XB - q - 3/RAMP, e + 3), (XB - q, e), (XB + q, e), (XB + q + 3/RAMP, e + 3)], 0, H)).intersect(box(XB - 1.1, XB + 1.1, 0, FACE + .1, -1, 9))
    hook = prism("YZ", [(y3 - .1, .55), (y3, .65), (y3 + B["hook"], .65 + B["hook"]), (y3 + B["hook"], 1.5), (y3 - .1, 1.5)], cx - .1, cx + 1.9)
    half = half.fuse(ring, bump, hook)
    return bar.fuse(rear, spine(), both(half)).clean()


Y3 = FACE + 2*T + B["turnGap"]
EAR = Y3 + .12 + B["earWall"]


def seat(s):
    """From the print position into the cutter."""
    return s.rotate(V(0, 0, 0), V(1, 0, 0), 180).translate(V(0, 0, ZB))


class Socket:
    """What the cutter needs: an ear with an opening. Same interface as the bolts' classes in bolts.py."""
    X1 = X1

    def body(self, wall_pts):
        from scipy.spatial import ConvexHull
        c = 1.2
        pts = np.array([(B["front"], -EAR), (X1 - c, -EAR), (X1, -EAR + c), (X1, EAR - c), (X1 - c, EAR), (B["front"], EAR), *wall_pts])
        return slab(pts[ConvexHull(pts).vertices], 0, ZB + .1)

    def cuts(self):
        g, y, x0 = .12, Y3 + .12, B["front"] - .1
        n = B["neck"]/2 + .25
        hole = box(x0, XM + g, -y, y, -1, 9)
        ledge = prism("XZ", [(x0 - .5, ZB - .8 + .05), (x0, ZB - .8 + .05), (x0 + .95, ZB + .2), (x0 + .95, 9), (x0 - .5, 9)], -4.4, 4.4).cut(box(-9, 9, -n, n, -1, 9))
        out = [hole.cut(ledge), box(-.2, x0 + .1, -n, n, -1, 3.2)]
        z0, z1 = ZB - 1.95 - .08, ZB
        for s in (-1, 1):
            a, b = XM, XM + .5 + g
            out.append(prism("XZ", [(a, z0), (b, z0), (b, z1 - .5 + .1), (a + .02, z1 + .1), (a, z1 + .1)], *sorted((s*(Y3 - 3.1), s*(Y3 - .1)))))          # for the tongues
            hx = TURN + T + B["turnGap"]/2
            out.append(box(hx - .25, hx + 2.05, *sorted((s*(y - .1), s*(y + B["hook"]))), ZB - 1.5 - .08, 9))          # catch for the hooks
            out.append(box(hx - .25, hx + .55, *sorted((s*(y - .1), s*(y + .7))), -1, 1.6))          # here a toothpick pushes the hook back
        return out


def bolt(pull=0.0, bumps=True, gap=B["gap"]):
    return seat(slider(gap, bumps=bumps).translate(V(pull, 0, 0)))


def spring(extra=0.0, mu=.35, **change):
    """Both hairpin springs, by bending along their centre line, with the push along the slide included. Thin beams, E 2000."""
    p = {**B, **change}
    xf, xc, xb, xr, xe, back, xm, turn = lay(**change)
    t, E, m, d, ramp = p["spring"] + extra, 2000, 400, p["click"], p["ramp"]
    yi, yo = FACE + t/2, FACE + 1.5*t + p["turnGap"]
    r = (t + p["turnGap"])/2
    cx, root = turn + t/2 + r, back + p["rearWall"]/2
    a = np.linspace(0, np.pi, m)
    x = np.concatenate([np.linspace(xb, cx, m), cx - r*np.sin(a), np.linspace(cx, root, m), np.full(m, root)])
    y = np.concatenate([np.full(m, yi), (yi + yo)/2 - r*np.cos(a), np.full(m, yo), np.linspace(yo, FACE - .1, m)])
    ds = np.hypot(np.diff(x), np.diff(y))
    x, y = (x[1:] + x[:-1])/2, (y[1:] + y[:-1])/2
    th = np.where(np.arange(len(x)) >= 3*m, p["rearWall"], t)          # the corner of the rear wall gives a little too
    side, along = xb - x, y - (W0 - d - SL*ZB/2)
    I = ZB*th**3/12
    c11, c12 = (side*side*ds/I).sum()/E, (side*along*ds/I).sum()/E
    out = dict(leg_mm=round(t, 2), bend_mm=d, jams_only_if_push_ratio_above=round(float(abs(c11/c12)), 1), push_ratio_on_the_ramp=round((ramp + mu)/(1 - mu*ramp), 2))
    for way, sg in (("open", 1), ("shut", -1)):
        best, strain = 0, 0
        for u in np.linspace(.02, d, 60):
            s = ramp*min(1, (d - u)/.06)          # straight ramps, rounded by the nozzle near the top
            q = (s + mu)/(1 - mu*s)
            f = u/(c11 + sg*c12*q)
            if f <= 0:
                best = float("inf")
                break
            best = max(best, 2*f*q)
            strain = max(strain, float((abs(f*side + sg*f*q*along)*th/2/I/E).max()*100))
        out[way] = dict(click_N=round(float(best), 1), glide_N=round(float(2*d/(c11 + sg*c12*mu)*mu), 1), strain_pct=round(strain, 2))
    return out


if __name__ == "__main__":
    print(dict(XF=XF, XC=XC, XB=XB, XR=XR, XE=XE, BACK=BACK, XM=XM, X1=X1, width=2*EAR, Y3=Y3))
    for mu in (.2, .35, .5):
        print(mu, spring(0, mu), spring(.15, mu)["open"], spring(.15, mu)["shut"])
