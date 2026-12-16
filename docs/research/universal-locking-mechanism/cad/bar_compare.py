"""The two flat bolts side by side, at one scale: figures/bolt-compare.png. Reads the STEP files of the two test plates.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/bar_compare.py     after bolts.py plate, and plate solid
"""
import cadquery as cq
import matplotlib.pyplot as plt

from figures import FIG, MOVE, show
from parts import HERE

a, b = (cq.importers.importStep(str(HERE/f"coupons/coupon{n}-bolt.step")).val() for n in (2, 3))
fig = plt.figure(figsize=(16, 9.6))
g = fig.add_gridspec(2, 2, height_ratios=(1.7, 1))
for i, (s, t) in enumerate(((a, "With the gap: 13.5 wide, grip 8"), (b, "Solid: 16 wide, grip 5"))):
    for j, (eye, up) in enumerate((((1, -.5, -.9), (1, 0, 0)), ((0, 0, -1), (1, 0, 0)))):
        show(fig.add_subplot(g[j, i]), [(s, MOVE, (0, 0, 0))], (eye, up), t if not j else "From the outer face", zoom=1.2*s.BoundingBox().DiagonalLength/b.BoundingBox().DiagonalLength)
fig.subplots_adjust(0, 0, 1, .95, .02, .06)
fig.savefig(FIG/"bolt-compare.png", dpi=110)
