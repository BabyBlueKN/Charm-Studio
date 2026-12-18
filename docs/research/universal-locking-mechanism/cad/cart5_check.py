"""Run from the research directory. All CAD comparisons use unrounded mm and mm³."""
import json
import math
import re

import cadquery as cq
import trimesh

import cart5 as k
from parts import GAP, HERE, HOME, V, WALL, box, vol
from thumb import notch

K = k.K
o, h = k.Y_OPEN, k.Y_SHUT
stamp = box(-14, 0, -18, 18, 0, 4).cut(notch()).translate(V(0, 0, HOME))
results = dict(labels="All dimensions, distances, counts and volumes calculated from nominal CAD unless marked assumed or estimated. No physical measurements.", checks={})


def require(name, value, ok):
    results["checks"][name] = dict(value=value, passed=bool(ok))
    if not ok:
        print("FAIL", name, value, flush=True)


def clear(name, pairs):
    overlaps, distances = [], []
    for a, b in pairs:
        overlaps.append(vol(a, b))
        distances.append(a.distance(b))
    require(name, dict(max_mm3=max(overlaps), min_mm=min(distances)), max(overlaps) < 1e-7)


def holds(name, pairs):
    v = min(vol(a, b) for a,b in pairs)
    require(name+"_min_interference_mm3", v, v > 1e-5)


def edge():
    return box(GAP, WALL, -12, 12, 0, 8).fuse(box(GAP, WALL+5, -12, 12, 0, 2.5), k.body()).cut(*k.cuts()).clean()


def export(name, part):
    if name in ("button", "bolt"):
        part = part.rotate(V(), V(1,0,0), 90)
    b = part.BoundingBox()
    part = part.translate(V(-(b.xmin+b.xmax)/2, -(b.ymin+b.ymax)/2, -b.zmin))
    path = HERE/"coupons"/("coupon24-"+name)
    step = path.with_suffix(".step")
    stl = path.with_suffix(".stl")
    cq.exporters.export(part, str(step))
    step.write_text(re.sub(r"(FILE_NAME\('[^']*',)'[^']*'", r"\1'2026-12-18T00:00:00'", step.read_text()), newline="\n")
    cq.exporters.export(part, str(stl), tolerance=.01, angularTolerance=.1)
    mesh = trimesh.load(stl)
    one = part.isValid() and len(part.Solids()) == 1 and mesh.is_volume and mesh.body_count == 1
    require(name+"_valid_one_solid_closed_mesh_size_mm", [b.xlen,b.ylen,b.zlen], one)


def check():
    c, cover, plain = edge(), k.cover(), k.cover(click=False)
    rim = c.fuse(c.translate(V(0,24,0))).clean()
    for name, part in dict(rim=rim, bolt=k.bolt(), button=k.button(), cover=cover).items():
        export(name, part)
    print("exported", flush=True)
    clear("seated", [(cover,c)])
    clear("bolt_insertion", [(k.bolt(0).translate(V(-i*.5,0,0)),c) for i in range(25)])
    bent = k.cover(K["flex"])
    require("estimated_bent_cover_valid", bent.Volume(), bent.isValid() and len(bent.Solids()) == 1)
    clear("button_from_below_except_click", [(k.button(0).translate(V(0,0,-d)),plain) for d in (6,4,3,2,1,.5,0)])
    clear("bent_ends_clear_centered_button", [(k.end_wall(e,K["flex"]),k.button(0)) for e in (-1,1)])
    fixed = c.fuse(k.bolt(0))
    assembly = bent.fuse(k.button(0))
    clear("compressed_cover_and_button_over_installed_bolt", [(assembly.translate(k.way(i*.25)),fixed) for i in range(21)])
    clear("release_in_notches", [(k.cover(f),fixed) for f in (0,.15,.3,.45)])
    print("assembly", flush=True)
    steps = [(k.button(s),k.bolt(s)) for s in [o+i*k.STROKE/16 for i in range(17)]]
    for name, pairs in dict(button_rim=[(a,c) for a,b in steps], bolt_rim=[(b,c) for a,b in steps],
                            button_bolt=steps, bolt_cover=[(b,cover) for a,b in steps],
                            button_cover_except_click=[(a,plain) for a,b in steps],
                            stamp_home=[(p,stamp) for pair in steps for p in pair]).items():
        clear(name,pairs)
    clicks = [vol(a,cover) for a,b in steps]
    require("click_only_mm3", clicks, max(clicks[0],clicks[-1]) < 1e-7 and min(clicks[2:-2]) > 0)
    for e,s in [(-1,o),(1,h)]:
        holds(str(e)+"_hook_lift", [(k.end_wall(e).translate(V(0,y,.35)),c) for y in (-k.g,k.g)])
        holds(str(e)+"_stop_backing", [(cover.translate(V(0,e*.25,0)),c)])
        holds(str(e)+"_button_stop", [(k.button(s+e*.25),plain)])
        holds(str(e)+"_button_lift", [(k.button(s).translate(V(0,0,.35)),plain)])
        holds(str(e)+"_button_down", [(k.button(s).translate(V(0,0,-.25)),c)])
    holds("stamp_lift", [(k.bolt(),stamp.translate(V(0,0,z))) for z in (-.8,.8)])
    play = K["slotGap"]*math.hypot(1,k.Q)+2*k.g+k.Q*(K["side"]+k.g)
    # Matched V slopes. At the centered click there is .04 extra depth.
    float_y = .04 / ((K["bump"]+.01)/.6)
    play += k.Q*float_y
    travel = K["travel"]-2*play
    nose = k.TIP+K["travel"]-play-GAP
    require("centered_clicks_after_translational_play_mm",dict(per_end=play,stroke=travel,nose_clear=nose), travel >= 3 and nose > 0)
    clear("open_after_play", [(k.bolt(o).translate(V(-play,0,0)),box(-20,GAP,-20,20,-5,20))])
    holds("stamp_lift_after_play", [(k.bolt().translate(V(play,0,0)),stamp.translate(V(0,0,z))) for z in (-.8,.8)])
    # The compressed hook has to pass the vertical pocket wall above its notch.
    throat = box(k.BR,k.TIP_X,k.CY1+k.g,k.END,k.ZF,k.ZT)
    gap = k.end_wall(1,K["flex"]).distance(throat)
    require("compressed_hook_throat_mm", gap, gap > .03)
    require("click_room_mm", K["slit"]-K["bump"]+k.g, K["slit"] > K["bump"])
    L, t, d = k.TIP_X-k.BR, K["bridge"], K["flex"]
    E, mu = 2000, .35
    force = E*(k.WALL_TOP-k.ZF)*t**3*d/(4*L**3)
    ramp = K["barb"]/K["barbRise"]
    span = k.Y1-k.Y0-.6
    press = 2*force*(ramp+mu)/(1-ramp*mu)
    results["estimated"] = dict(assumed_modulus_MPa=E, assumed_friction=mu, assumed_tip_motion_mm=d,
                                snap_strain_pct=150*d*t/L**2, two_end_press_N=press,
                                click_strain_pct=1200*(K["bump"]-k.g)*K["beam"]/span**2)
    results["footprint_mm"] = [k.END-k.START,k.EDGE-WALL-5]
    results["estimated_drive_force_ratio_by_assumed_friction"] = {str(m):k.drive(m) for m in (.15,.25,.35,.45)}
    (HERE/"data/cartridge5.json").write_text(json.dumps(results,indent=2)+"\n",newline="\n")
    assert all(v["passed"] for v in results["checks"].values())


if __name__ == "__main__":
    check()
