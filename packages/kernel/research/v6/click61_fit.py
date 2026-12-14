"""Handle V6.1 TwistLock geometry. Z0 rear plane, stamp at z < 0.

V6.1 keeps the V6.0 mechanism (reverse-cone boss, two fixed-fixed PETG leaves,
four dimples, diagonal entry, 45 degree turn) and changes its dimensions after
the independent review in docs/review/v6-twistlock/REVIEW.md:

* shorter insert, so the floor gap survives recess-ceiling bridge sag;
* softer, longer leaves with fully rounded slot ends and a wider stop gap;
* deeper, wider dimples with blended edges and a matching rounded pad;
* the pad's lower corner rounded so contact runs on a curved surface.

V6.0 stays in click_fit.py and its compiled parts stay immutable.
"""
import json
from math import atan2, cos, radians, sin, sqrt, tan
from types import SimpleNamespace

import cadquery as cq
from OCP.BRepFilletAPI import BRepFilletAPI_MakeFillet
from shapely.geometry import Point, box as sbox
from shapely import affinity

from click_motion import P as P60, ROOT, radius
from click_fit import round_sweep
from model import disk, spin, box, grip
from round_study import cone

P = SimpleNamespace(**{**vars(P60), **json.loads(
    (ROOT/"packages/defaults/research/v6.1-click.json").read_text())})


def tip(p):
    return radius(p.pointZ, p)-p.bias-p.drop


def boss_profile(z, p, error=0.):
    """Exact design section of the boss at height z (shapely polygon)."""
    r = radius(z, p)+error
    section = Point(0, 0).buffer(r, 1440)
    b = p.flats/2+error
    section = section.intersection(affinity.rotate(sbox(-50, -b, 50, b), p.insert, origin=(0, 0)))
    c = r+p.cupR-p.drop
    for a in (0, 90, 180, 270):
        section = section.difference(Point(c*cos(radians(a)), c*sin(radians(a))).buffer(p.cupR, 720))
    # Round every convex edge (dimple lips and flat edges) with the blend radius. Segmentize
    # first: GEOS erodes too far when a long flat edge meets very short arc segments.
    return section.segmentize(0.02).buffer(-p.blend, resolution=90).buffer(p.blend, resolution=90)


def _fillet(shape, edges, radii):
    mk = BRepFilletAPI_MakeFillet(shape.wrapped)
    for e, r in zip(edges, radii):
        mk.Add(r, e.wrapped)
    mk.Build()
    if not mk.IsDone():
        raise ValueError("boss fillet failed")
    return cq.Shape.cast(mk.Shape())


def boss(p, error=0.):
    """Exact boss: reverse cone cut by the entry flats and four pockets, lip edges rounded.

    Convex lip edges get the blend radius. The concave cone/flat seam (a hyperbola) must be
    in the same fillet call for OCCT to close the corners, so it gets a token 0.03 mm radius
    that adds no material on the entry path. One call over all edges fails in OCCT, so the
    edges go in three groups, matched by position: a topology change raises.
    """
    d, b = p.depth, p.flats/2+error
    root, top = radius(-d, p)+error, radius(0, p)+error
    post = spin(cone(root, top, -d, d).intersect(box(-top-1, top+1, -b, b, -d, 0)), p.insert)
    pocket = round_sweep(root+p.cupR-p.drop, -d, p.cupR, d, top-root)
    post = post.cut(*(spin(pocket, i) for i in range(0, 360, 90))).clean()
    lips = [e for e in post.Edges() if e.BoundingBox().zlen > 0.3]
    if len(lips) != 14:
        raise ValueError(f"boss lip topology changed: {len(lips)} edges")
    centres = [e.Center() for e in lips]
    full = [i for i, e in enumerate(lips) if e.BoundingBox().zlen > 2.4]
    # Each flat carries one chain: two lips on either side and the seam between them.
    flat = (p.insert+90) % 360
    side = [i for i in range(14) if i not in full]
    near = [i for i in side if cos(atan2(centres[i].y, centres[i].x)-radians(flat)) > 0]
    far = [i for i in side if i not in near]
    if len(full) != 4 or len(near) != 5 or len(far) != 5:
        raise ValueError("boss lip grouping failed")
    for group in (full, near, far):
        edges = [min(post.Edges(), key=lambda e: (e.Center()-centres[i]).Length) for i in group]
        if any((e.Center()-centres[i]).Length > 0.02 for e, i in zip(edges, group)):
            raise ValueError("boss lip edge not found for fillet")
        radii = [0.03 if lips[i].geomType() == "HYPERBOLA" else p.blend for i in group]
        post = _fillet(post, edges, radii)
    if not post.isValid():
        raise ValueError("filleted boss is invalid")
    return post


def stamp(p, error=0., mouth_error=0.):
    d = p.depth
    R = p.opening/2+mouth_error
    cut = disk(R, -p.straight, p.straight+1).fuse(cone(p.floor/2+mouth_error, R, -d, d-p.straight))
    m = p.coupon/2
    back = box(-m, m, -m, m, -p.back, 0).cut(cut)
    post = boss(p, error)
    return back.fuse(post).clean(), post


def tool(p):
    """Recess cutter in the app's stamp frame (rear face down after the flip)."""
    d = p.depth
    cut = disk(p.opening/2, -p.straight, p.straight+1).fuse(
        cone(p.floor/2, p.opening/2, -d, d-p.straight)).cut(boss(p)).clean()
    return cut.rotate((0, 0, 0), (1, 0, 0), 180)


def insert(p):
    return p.depth-p.endGap


def body(p):
    d = insert(p)
    mouth = p.opening/2
    r = mouth-p.outerGap
    foot = p.floor/2-p.footGap
    outer = cone(foot, r, -d, d-p.straight).fuse(disk(r, -p.straight, p.straight),
            disk(mouth+p.land, 0, p.plate), grip(p)).clean()
    R = p.bossD/2+p.postRelief
    depth = R-p.bridgeD/2
    void = disk(R, -p.depth, p.depth+p.roofGap).fuse(cone(R, p.bridgeD/2, p.roofGap, depth))
    channel = box(-p.halfSpan, p.halfSpan, p.channelY, p.channelEnd, -p.depth, p.ceiling)
    channel = (cq.Workplane(obj=channel).edges("|Z").fillet(p.corner)
               .edges(">Z").chamfer(p.vault).val())
    return outer.cut(void, channel, spin(channel, 180)).clean()


def _root_fillets(p):
    """Concave fillets where each leaf meets the channel end walls (round slot ends)."""
    d = insert(p)
    L, y, w = p.halfSpan, p.springY, p.springWidth
    h = d+p.springTop
    parts = []
    for sx in (-1, 1):
        for y0, sy, rho in ((y, -1, p.rootRoundIn), (y+w, 1, p.rootRoundOut)):
            corner = box(min(sx*L, sx*(L-rho)), max(sx*L, sx*(L-rho)),
                         min(y0, y0+sy*rho), max(y0, y0+sy*rho), -d, h-d)
            hole = cq.Solid.makeCylinder(rho, h, (sx*(L-rho), y0+sy*rho, -d))
            parts.append(corner.cut(hole))
    return parts


def _nose(p, cy, u):
    """Pad: R noseR circles in every horizontal slice, centre path vertical then
    retreating 1:1 above pointZ, with the corner of that path rounded by padEdge."""
    d = insert(p)
    r, z0, rho = p.noseR, p.pointZ, p.padEdge
    t = rho*tan(radians(22.5))
    y, w = p.springY, p.springWidth
    stop = min(0., z0+(y+u-cy)/p.noseSlope)
    za, zb = z0-t, z0+t/sqrt(2)
    lower = disk(r, -d, za+d).translate((0, cy, 0))
    rings = []
    for k in range(9):
        z = za+(zb-za)*k/8
        off = rho-sqrt(max(0., rho*rho-(z-za)**2))
        rings.append(cq.Wire.makeCircle(r, cq.Vector(0, cy+off, z), cq.Vector(0, 0, 1)))
    arc = cq.Solid.makeLoft(rings, ruled=False)
    upper = round_sweep(cy+(zb-z0), zb, r, stop-zb, stop-zb)
    end = cy+(stop-z0)*p.noseSlope
    web = (cq.Workplane("YZ").polyline([(cy, -d), (y+u+w/2, -d), (y+u+w/2, stop),
            (end, stop), (cy, z0)]).close().extrude(r, both=True).val())
    return lower.fuse(arc, upper, web).clean()


def spring(p, u=0.):
    # Prescribed fixed-end beam shape, not nonlinear FEA. Keep end slopes zero.
    L = p.halfSpan
    y, w = p.springY, p.springWidth
    d = insert(p)
    wp = cq.Workplane("XY", origin=(0, 0, -d)).moveTo(-L, y)
    for t, sign in [(y, 1), (y+w, -1)]:
        if sign < 0:
            wp = wp.lineTo(L, t)
        wp = wp.bezier([(-sign*L*2/3, t), (-sign*L/3, t+u), (0, t+u)], includeCurrent=True)
        wp = wp.bezier([(sign*L/3, t+u), (sign*L*2/3, t), (sign*L, t)], includeCurrent=True)
    beam = wp.close().extrude(d+p.springTop).val()
    return beam.fuse(_nose(p, tip(p)+p.noseR+u, u), *_root_fillets(p)).clean()


def assembly(core, p, u):
    pad = spring(p, u)
    return core.fuse(pad, spin(pad, 180)).clean()


def handle(p):
    """Handle in the app frame: upright, insertion end on the bed at z = 0."""
    return assembly(body(p), p, 0.).translate((0, 0, insert(p)))
