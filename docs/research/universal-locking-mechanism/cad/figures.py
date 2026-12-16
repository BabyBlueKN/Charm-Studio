"""Pictures for the lock study, drawn straight from the CAD in parts.py. Writes figures/*.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/figures.py [name ...]
"""
import json
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import vtk
from vtk.util.numpy_support import vtk_to_numpy

from check_parts import Edge, cutter, stamp
from parts import C, GAP, HERE, HOME, I, Insert, K, LIP, N, NUB_Z, S, SLIDE_HOME, Slide, T0, T1, V, WALL, Click, box, vol

FIG = HERE/"figures"
FIG.mkdir(exist_ok=True)
PRESS, OUTER, BLADE = ((-.75, -.7, -1.0), (0, 0, -1)), ((1.0, -.8, -.7), (0, 0, -1)), ((1.0, .8, .9), (0, 0, 1))
INK, CUT, STAMP, MOVE, EDGE = "#1f2d3d", "#8fb8b1", "#f0c38a", "#d9674e", "#33475b"
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 10, "text.color": INK, "axes.edgecolor": INK, "savefig.facecolor": "white"})


def section(shape, plane, at):
    """Outline loops of a cut through a solid: plane 'xz' at y, or 'xy' at z."""
    big, t = 200, 1e-3
    s = box(-big, big, at - t, at + t, -big, big) if plane == "xz" else box(-big, big, -big, big, at - t, at + t)
    out = []
    for solid in shape.intersect(s).Solids():
        for f in solid.Faces():
            n = f.normalAt()
            k = n.y if plane == "xz" else n.z
            if k > .9:
                loops = []
                for w in [f.outerWire(), *f.innerWires()]:
                    pts = []
                    for e in w.Edges():
                        e = e
                    pts = [p for p in w.positions(np.linspace(0, 1, 600))]
                    loops.append([(p.x, p.z) if plane == "xz" else (p.x, p.y) for p in pts])
                out.append(loops)
    return out


def fill(ax, shape, plane, at, colour, **kw):
    from matplotlib.path import Path as MP
    from matplotlib.patches import PathPatch
    for loops in section(shape, plane, at):
        v, c = [], []
        for l in loops:
            v += l + [l[0]]
            c += [MP.MOVETO] + [MP.LINETO]*(len(l) - 1) + [MP.CLOSEPOLY]
        ax.add_patch(PathPatch(MP(v, c), facecolor=colour, edgecolor=EDGE, lw=.9, **kw))


def note(ax, text, xy, to, **kw):
    ax.annotate(text, xy, to, fontsize=kw.pop("size", 9), ha=kw.pop("ha", "center"), va="center", arrowprops=dict(arrowstyle="-|>", lw=.8, color=INK, shrinkA=2, shrinkB=0), **kw)


def dim(ax, a, b, text, off=(0, 0), ha="center"):
    ax.annotate("", a, b, arrowprops=dict(arrowstyle="<|-|>", lw=.8, color="#335c8a", shrinkA=0, shrinkB=0))
    ax.text((a[0] + b[0])/2 + off[0], (a[1] + b[1])/2 + off[1], text, color="#335c8a", fontsize=8.5, ha=ha, va="center")


def frame(ax, x, y, title):
    ax.set(xlim=x, ylim=y, aspect="equal")
    ax.axis("off")
    ax.set_title(title, fontsize=11, loc="left", color=INK)


def show(ax, items, view, title="", zoom=1.25, light=None):
    """Shaded picture of solids: (shape, colour, (dx, dy, dz)). `view` is (direction to the eye, up)."""
    ren = vtk.vtkRenderer()
    ren.SetBackground(1, 1, 1)
    for shape, colour, d in items:
        vs, fs = shape.tessellate(.02, .2)
        pts, cells = vtk.vtkPoints(), vtk.vtkCellArray()
        for v in vs:
            pts.InsertNextPoint(v.x + d[0], v.y + d[1], v.z + d[2])
        for f in fs:
            cells.InsertNextCell(3, f)
        poly = vtk.vtkPolyData()
        poly.SetPoints(pts)
        poly.SetPolys(cells)
        edges = vtk.vtkFeatureEdges()
        whole = vtk.vtkCleanPolyData()          # joins the faces' own corner points, or no edge is found
        whole.SetInputData(poly)
        edges.SetInputConnection(whole.GetOutputPort())
        edges.SetFeatureAngle(25)
        edges.BoundaryEdgesOff()
        for src, rgb, wide in ((poly, colour, 0), (edges, EDGE, 2)):
            m = vtk.vtkPolyDataMapper()
            m.ScalarVisibilityOff()
            m.SetResolveCoincidentTopologyToPolygonOffset()
            m.SetInputData(src) if not wide else m.SetInputConnection(src.GetOutputPort())
            a = vtk.vtkActor()
            a.SetMapper(m)
            a.GetProperty().SetColor(matplotlib.colors.to_rgb(rgb))
            a.GetProperty().SetAmbient(.35)
            a.GetProperty().SetDiffuse(.7)
            if wide:
                a.GetProperty().SetLineWidth(wide)
                a.GetProperty().LightingOff()
            ren.AddActor(a)
    win = vtk.vtkRenderWindow()
    win.SetOffScreenRendering(1)
    win.SetMultiSamples(8)
    win.SetSize(1200, 950)
    win.AddRenderer(ren)
    cam = ren.GetActiveCamera()
    cam.SetFocalPoint(0, 0, 0)
    cam.SetPosition(*view[0])
    cam.SetViewUp(*view[1])
    cam.ParallelProjectionOn()
    ren.ResetCamera()
    cam.Zoom(zoom)
    ren.ResetCameraClippingRange()
    win.Render()
    grab = vtk.vtkWindowToImageFilter()
    grab.SetInput(win)
    grab.ReadFrontBufferOff()
    grab.Update()
    img = grab.GetOutput()
    w, h, _ = img.GetDimensions()
    ax.imshow(vtk_to_numpy(img.GetPointData().GetScalars()).reshape(h, w, -1)[::-1, :, :3])
    ax.axis("off")
    ax.set_title(title, fontsize=11, color=INK)


def build(cls, k=0., tilt=0., stand=WALL):
    e, m = Edge(k, 20), cls() if cls is Slide else cls(stand, tilt)
    a, b = (-6.5, 6.5) if cls is Slide else (T0, T1) if cls is Click else (m.span[0] - 2, m.span[1] + 2)
    body = cutter(e).fuse(m.body(e.wall_pts(a, b))).cut(e.band(-14, GAP, -1, 18))
    for c in m.cuts():
        body = body.cut(c)
    return body.clean(), stamp(e), m


def trim(s, y0, y1, x0=-9):
    return s.intersect(box(x0, 40, y0, y1, -5, 30))


def click():
    body, st, m = build(Click)
    fig, ax = plt.subplots(1, 2, figsize=(13, 5.6))
    for a, d, h, t in ((ax[0], 0, HOME, "At home: the nub rests in the notch, the spring is relaxed"), (ax[1], .55, 1.35, "Pushed down to stamp: the nub springs back over the edge")):
        fill(a, body, "xz", 0, CUT)
        fill(a, st.translate(V(0, 0, h)), "xz", 0, STAMP)
        fill(a, m.finger(d), "xz", 0, MOVE)
        frame(a, (-9, 11), (19.5, -5.5), t)
    a = ax[0]
    note(a, "stamp", (-5, 5), (-6.5, 12.5))
    note(a, "notch in the stamp's\nedge, 0.70 deep", (-.55, 1.9), (-6, -3.6))
    note(a, "spring finger with nub", (3.6, 1.2), (1.4, -3.0))
    note(a, "flat rim, on the print bed", (5.8, 0), (8.6, -1.8))
    note(a, "cutter wall and blade:\nnot changed", (1.2, 12), (6.5, 13))
    dim(a, (-.9, 17), (-.9, 7.2), "9.8 mm free\nfor the dough", (-2.6, 2))
    fig.suptitle("Click: section through the nub. Pressing face up, blade down", x=.01, ha="left", fontsize=13)
    fig.tight_layout()
    fig.savefig(FIG/"click-section.png", dpi=130)
    plt.close(fig)

    fig, ax = plt.subplots(1, 2, figsize=(13, 6.2))
    for a, d, sx, t in ((ax[0], 0, 0, "At rest"), (ax[1], .6, 0, "While the stamp passes")):
        fill(a, body, "xy", 1.65, CUT)
        fill(a, (st if not d else stamp(Edge(0, 20), False)).translate(V(sx, 0, HOME)), "xy", 1.65, STAMP)
        fill(a, m.finger(d), "xy", 1.65, MOVE)
        frame(a, (-6, 13), (-7, 19), t)
    a = ax[0]
    i, r, s, dd = m.lay
    dim(a, (WALL + i + .6, 0), (WALL + i + .6, 12), "12.00", (2.6, 0.6))
    note(a, "arm 1.20 thick,\n3.00 high", (WALL + i + 1.0, 8), (11, 9.5))
    note(a, "slot 1.10: also the stop", (WALL + s - .5, 4.5), (10.3, 5.6), size=8.5)
    note(a, "slot 0.60", (WALL + .3, 6.5), (-2.6, 9.2))
    note(a, "nub 3.00 wide", (1.6, 0), (-3, -5.6))
    note(a, "window 4.20 wide", (1.2, -1.85), (4.8, -6))
    note(a, "rim 1.20", (WALL + dd - .5, 1), (10.3, 1.5))
    note(a, "rounded root", (WALL + s - .6, 12.5), (11, 14.5))
    fig.suptitle("Click: seen from above, cut 1.65 mm from the pressing face", x=.01, ha="left", fontsize=13)
    fig.tight_layout()
    fig.savefig(FIG/"click-plan.png", dpi=130)
    plt.close(fig)

    fig = plt.figure(figsize=(16, 5.2))
    top = m.finger()
    show(fig.add_subplot(131), [(trim(body, -10, 18), CUT, (0, 0, 0)), (top, MOVE, (0, 0, 0))], PRESS, "Cutter, pressing side. One piece; only the spring is coloured")
    show(fig.add_subplot(132), [(trim(st, -10, 18), STAMP, (0, 0, 0))], OUTER, "Stamp, seen from its edge: one small notch")
    show(fig.add_subplot(133), [(trim(body, -10, 18), CUT, (0, 0, 0)), (top, MOVE, (0, 0, 0)), (trim(st, -10, 18), STAMP, (0, 0, HOME))], PRESS, "Together, at home")
    fig.subplots_adjust(0, 0, 1, .93, .02)
    fig.savefig(FIG/"click-3d.png", dpi=130)
    plt.close(fig)


def insert():
    body, st, m = build(Insert)
    p = m.part()
    fig, ax = plt.subplots(1, 2, figsize=(13, 6.4))
    a = ax[0]
    fill(a, body, "xy", 1.4, CUT)
    fill(a, st.translate(V(0, 0, HOME)), "xy", 1.4, STAMP)
    fill(a, p, "xy", 1.4, MOVE)
    fill(a, m.key(), "xy", 1.4, INK)
    frame(a, (-6, 14), (-8.5, 21), "From above, cut through the middle of the rails")
    note(a, "insert, printed apart", (6.3, 8), (11.2, 10.5))
    note(a, "V rail, 0.60 high,\n0.15 gap", (5.4, 15.5), (11.2, 17.5))
    note(a, "window", (1.2, -1.85), (-3, -6))
    note(a, "key: 3 mm bit of\n1.75 filament", (5.2, 15.1), (-2.5, 18.5))
    a = ax[1]
    fill(a, body, "xz", 0, CUT)
    fill(a, st.translate(V(0, 0, HOME)), "xz", 0, STAMP)
    fill(a, p, "xz", 0, MOVE)
    frame(a, (-9, 11), (19, -4), "Section through the nub: same notch, same spring")
    fig.suptitle("Click insert", x=.01, ha="left", fontsize=13)
    fig.tight_layout()
    fig.savefig(FIG/"insert-sections.png", dpi=130)
    plt.close(fig)
    fig = plt.figure(figsize=(16, 5.2))
    show(fig.add_subplot(131), [(p, MOVE, (0, 0, 0)), (m.key(), INK, (0, 0, -6))], PRESS, "The insert in one part, and its key")
    show(fig.add_subplot(132), [(trim(body, -10, 20), CUT, (0, 0, 0)), (p, MOVE, (13, 0, 0)), (m.key(), INK, (0, 0, -8))], OUTER, "It slides into the cutter's lip from outside")
    show(fig.add_subplot(133), [(trim(body, -10, 20), CUT, (0, 0, 0)), (p, MOVE, (0, 0, 0)), (m.key(), INK, (0, 0, 0)), (trim(st, -10, 20), STAMP, (0, 0, HOME))], PRESS, "Together, at home")
    fig.subplots_adjust(0, 0, 1, .93, .02)
    fig.savefig(FIG/"insert-3d.png", dpi=130)
    plt.close(fig)


def slide():
    body, st, m = build(Slide)
    fig, ax = plt.subplots(1, 3, figsize=(16, 5.6))
    for a, q, t in ((ax[0], 0, "Shut: the bolt stands in the notch"), (ax[1], S["travel"], "Open: the bolt is behind the wall")):
        fill(a, body, "xz", 0, CUT)
        fill(a, st.translate(V(0, 0, SLIDE_HOME)), "xz", 0, STAMP)
        fill(a, m.bolt(q), "xz", 0, MOVE)
        frame(a, (-8, 16), (19, -4.5), t)
    note(ax[0], "thumb pushes here", (12.2, 2.5), (11, 9))
    note(ax[0], "flat floor, 1.00", (6, .5), (5, -3))
    dim(ax[1], (12.2, 5.4), (13.8, 5.4), "1.8 travel", (0, 1.2))
    a = ax[2]
    fill(a, body, "xy", 1.6, CUT)
    fill(a, st.translate(V(0, 0, SLIDE_HOME)), "xy", 1.6, STAMP)
    fill(a, m.bolt(0), "xy", 1.6, MOVE)
    frame(a, (-6, 16), (-10.5, 10.5), "From above: two side arms snap into dents")
    note(a, "side arm 0.80", (5, 3.4), (8, 9))
    note(a, "dents: shut, open", (4.6, -4.5), (3, -9.2))
    fig.suptitle("Slide: a bolt pushed in by the thumb", x=.01, y=1.03, ha="left", fontsize=13)
    fig.tight_layout()
    fig.savefig(FIG/"slide-sections.png", dpi=130, bbox_inches="tight")
    plt.close(fig)
    fig = plt.figure(figsize=(16, 5.2))
    low = lambda q: q.intersect(box(-20, 40, -10, 10, -5, 8))
    show(fig.add_subplot(131), [(m.bolt(), MOVE, (0, 0, 0))], BLADE, "The bolt: two side arms, a nose and a thumb rib")
    show(fig.add_subplot(132), [(low(body), CUT, (0, 0, 0)), (m.bolt(), MOVE, (13, 0, 0))], BLADE, "It slides into the lip from outside (blade cut away)")
    show(fig.add_subplot(133), [(low(body), CUT, (0, 0, 0)), (m.bolt(), MOVE, (0, 0, 0)), (trim(st, -10, 10), STAMP, (0, 0, SLIDE_HOME))], BLADE, "Shut")
    fig.subplots_adjust(0, 0, 1, .93, .02)
    fig.savefig(FIG/"slide-3d.png", dpi=130)
    plt.close(fig)


if __name__ == "__main__":
    for f in (sys.argv[1:] or ["click", "insert", "slide"]):
        globals()[f]()
        print(f, flush=True)
