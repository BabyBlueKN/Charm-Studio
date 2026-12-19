"""Pictures for DURABILITY.md and the test sheet, from the exact CAD. Run with the CadQuery Python."""
import math

import cadquery as cq
import matplotlib
import numpy as np

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from click import C, HERE, P, TIGHT, click_handle, disc, spin  # noqa: E402
from wedge import RAMPS, ramp_depth  # noqa: E402

OUT = HERE.parents[3]/"docs/research/v7/durability"
PLA, PET, INK, RED = np.array([232, 171, 86]), np.array([40, 161, 166]), "#142e42", "#b3402f"
unit = lambda v: np.array(v, float)/np.linalg.norm(v)


def view(items, eye, span, center, px=900, up=(0, 0, 1)):
    z = unit(eye); x = unit(np.cross(up, z)); y = np.cross(z, x)
    depth, rgb = np.full((px, px), -1e5), np.full((px, px, 3), 255, np.uint8)
    for shape, col in items:
        v, f = shape.tessellate(.01, .1)
        pts = (np.array([q.toTuple() for q in v]) - center) @ np.array([x, -y, z]).T*(px/span) + [px/2, px/2, 0]
        for a, b, c in pts[f]:
            u, w = b - a, c - a; n = np.cross(u, w)
            if abs(n[2]) < 1e-9: continue
            x0, y0 = np.maximum(0, np.minimum(np.minimum(a, b), c)[:2].astype(int))
            x1, y1 = np.minimum(px, np.maximum(np.maximum(a, b), c)[:2].astype(int) + 1)
            if x1 <= x0 or y1 <= y0: continue
            Y, X = np.ogrid[y0:y1, x0:x1]
            i = ((X - a[0])*w[1] - (Y - a[1])*w[0])/n[2]; j = ((Y - a[1])*u[0] - (X - a[0])*u[1])/n[2]
            d = a[2] + i*u[2] + j*w[2]; old = depth[y0:y1, x0:x1]
            m = (i >= -1e-7) & (j >= -1e-7) & (i + j <= 1.0000001) & (d > old)
            old[m] = d[m]
            shade = .5 + .62*max(0, (unit(n)*np.sign(n[2])) @ unit((.38, -.6, .76)))
            rgb[y0:y1, x0:x1][m] = np.clip(col*shade, 0, 255)
    return rgb


def pieces():
    h, d = click_handle(), disc("normal")
    low = lambda s: s.intersect(cq.Solid.makeBox(40, 40, 20, cq.Vector(-20, -20, -21.6)))
    cut = lambda a: view([(low(d), PLA), (low(spin(h, a)), PET)], (0, 0, 1), 18, (0, 0, 0), up=(0, 1, 0))
    panels = [(view([(h, PET)], (.5, -.9, .9), 24, (0, 0, 5)), "Click handle: a thin slit on each side"),
              (view([(d, PLA)], (.3, -.5, 1), 25, (0, 0, -1)), "Disc 4: four notches, two small ridges inside"),
              (cut(45), "Cut through: dropped in"), (cut(8), "Nubs bend inward over the ridges"), (cut(0), "Locked: nubs behind the ridges")]
    fig, ax = plt.subplots(1, 5, figsize=(22, 5))
    for a, (im, t) in zip(ax, panels): a.imshow(im); a.set_title(t, color=INK, fontsize=13); a.axis("off")
    fig.tight_layout(); fig.savefig(OUT/"click-pieces.png", dpi=90); plt.close(fig)


def steps():
    """Ramp as designed against the layer steps the slicer makes of it (disc layer tops 0.96, 1.20, 1.46 mm)."""
    tops, mids = (0.96, 1.20, 1.46, 1.73), (0.84, 1.08, 1.33, 1.595)
    th = np.linspace(70.2, 112, 400); turn = 112 - th
    fig, ax = plt.subplots(1, 3, figsize=(15, 4.2), sharey=True)
    for a, (name, shift) in zip(ax, (("Disc 1, loose", .1), ("Disc 2, normal", 0), ("Disc 3, tight", -.1))):
        real = np.array([ramp_depth(t) - (P.tabUnder + shift) for t in th])
        printed = np.array([max(t for t, m in zip(tops, mids) if m <= v) for v in real])
        a.plot(turn, real, "--", color="#6b7a86", lw=2, label="ramp as designed")
        a.plot(turn, printed, color="#c77d1f", lw=3, label="ramp as sliced")
        a.axhspan(1.12, 1.44, color="#28a1a6", alpha=.18, lw=0); a.axhline(1.12, color="#28a1a6", lw=2, label="rib tip"); a.axhline(1.44, color="#28a1a6", lw=2, ls=":", label="rib foot")
        for x in (9, 35): a.axvline(x, color=INK, lw=1, alpha=.5)
        a.set_title(name, color=INK); a.set_xlabel("degrees along the ramp (thin lines: the two ribs when locked)"); a.set_ylim(1.5, .9); a.grid(alpha=.2)
    ax[0].set_ylabel("depth below the stamp's back, mm"); ax[0].legend(loc="lower left", fontsize=9)
    fig.tight_layout(); fig.savefig(OUT/"ramp-steps.png", dpi=90); plt.close(fig)


if __name__ == "__main__":
    steps(); pieces()
