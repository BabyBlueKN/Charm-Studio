"""LK-01. Run after reverse_check.py. One ring and one copy of each loose part."""
from pathlib import Path
from tempfile import TemporaryDirectory

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

import module_coupon
import reverse as k
from figures import CUT, FIG, MOVE, STAMP, show
from parts import HERE, V, put
from side_plate import GOLD, flat
from strong_plate import save


def export(parts):
    # save also emits STEP. Keep that side product in a temporary directory.
    dest = HERE/"coupons"
    original = module_coupon.OUT
    with TemporaryDirectory(dir=dest) as folder:
        try:
            # strong_plate.save reads STL back from its own HERE/coupons path.
            import strong_plate
            old_root = strong_plate.HERE
            strong_plate.HERE = Path(folder)
            module_coupon.OUT = Path(folder)/"coupons"
            module_coupon.OUT.mkdir()
            for name, shape in parts.items():
                stem = "coupon19r-"+name
                result = save(shape, stem)
                print(stem, result)
                if not (result["one_solid"] and result["closed_mesh"]):
                    raise ValueError(stem)
            for path in module_coupon.OUT.glob("*.stl"):
                path.replace(dest/path.name)
        finally:
            module_coupon.OUT = original
            strong_plate.HERE = old_root


def plate():
    body = k.ring()
    export(dict(ring=body, bolt=flat(k.bolt(1)), rocker=flat(k.rocker(.5)),
                button=flat(k.button(1), True), cover=flat(k.cover(), True)))
    origin = (0, 0, 0)
    blue, purple = "#699ac8", "#7455a0"
    view = ((1, -.6, 1.5), (0, 0, 1))
    plan = ((0, 0, 1), (0, 1, 0))
    def moving(t):
        return [(k.bolt(t), GOLD, origin), (k.rocker(t), purple, origin),
                (k.button(t), MOVE, origin), (k.cover(), blue, origin)]
    def drive(t):
        return moving(t)[:2]+[(k.button(t).intersect(k.box(0, 20, 0, 20, 0, k.B-.01)), MOVE, origin),
                             (k.pin(k.X, k.A, k.H, k.Z, k.U), CUT, origin)]
    assembly = [(body, CUT, origin), (k.disc(), STAMP, origin)]
    for q in k.SITES:
        assembly += [(put(s, q), color, origin) for s, color, _ in moving(1)]
    exploded = [(s, col, (0, 0, dz)) for (s, col, _), dz in zip(moving(0), (0, 4, 9, 17))]
    views = [("01    Bolt, rocker, button and cover", exploded, view),
             ("02    Button under both rails", moving(0), view),
             ("03    Three locks on the ring", assembly, view),
             ("Open    /    red pin in, gold bolt back", drive(0), plan),
             ("Halfway    /    bar turns on the green pin", drive(.5), plan),
             ("Shut    /    red pin out, gold bolt in", drive(1), plan)]
    fig = plt.figure(figsize=(16, 10))
    for i, (title, items, camera) in enumerate(views, 1):
        show(fig.add_subplot(2, 3, i), items, camera, title, zoom=1.18)
    fig.subplots_adjust(.02, .02, .98, .94, .05, .12)
    fig.savefig(FIG/"reverse.png", dpi=110)
    plt.close(fig)


if __name__ == "__main__":
    plate()

