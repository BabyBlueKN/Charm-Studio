"""V7 WedgeLock figure sheet from the exact CAD. Writes docs/research/v7/wedge-sheet.png."""
import numpy as np, cadquery as cq
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import maximum_filter, minimum_filter
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from wedge import P, stamp, handle_use, turned, clamp, ROOT

INK = (20, 46, 66); PLA = [232, 171, 86]; PET = [40, 161, 166]; BG = (244, 247, 248); CUT = [200, 70, 60]
F = lambda n, b=False: ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans" + ("-Bold" if b else "") + ".ttf", n)
unit = lambda v: np.array(v, float) / np.linalg.norm(v)

def view(items, eye, span, center, size, up=(0, 0, 1)):
    W, H = np.array(size) * 2
    z = unit(eye)
    upv = np.array(up, float) if abs(unit(eye) @ unit(up)) < 0.99 else np.array([0, 1, 0.])
    x = unit(np.cross(upv, z)); y = np.cross(z, x)
    M = np.array([x, -y, z]).T
    depth = np.full((H, W), -1e5); rgb = np.full((H, W, 3), BG, np.uint8)
    for shape, col in items:
        v, f = shape.tessellate(.006, .08)
        pts = (np.array([q.toTuple() for q in v]) - center) @ M * (W / span) + [W / 2, H / 2, 0]
        for a, b, c in pts[f]:
            u, w = b - a, c - a; n = np.cross(u, w)
            if abs(n[2]) <= 1e-9: continue
            x0, y0 = np.maximum(0, np.minimum(np.minimum(a, b), c)[:2].astype(int))
            x1, y1 = np.minimum([W, H], np.maximum(np.maximum(a, b), c)[:2].astype(int) + 1)
            if x1 <= x0 or y1 <= y0: continue
            Y, X = np.ogrid[y0:y1, x0:x1]
            i = ((X - a[0]) * w[1] - (Y - a[1]) * w[0]) / n[2]
            j = ((Y - a[1]) * u[0] - (X - a[0]) * u[1]) / n[2]
            D = depth[y0:y1, x0:x1]; d = a[2] + i * u[2] + j * w[2]
            m = (i >= -1e-7) & (j >= -1e-7) & (i + j <= 1.0000001) & (d > D)
            D[m] = d[m]
            nn = unit(n) * np.sign(n[2]); light = max(0, nn @ unit((.38, -.6, .76)))
            rgb[y0:y1, x0:x1][m] = np.clip(np.array(col) * (.5 + .62 * light), 0, 255)
    e = (maximum_filter(depth, 3) - minimum_filter(depth, 3) > 6) & (depth > -1e4)
    rgb[e] = (rgb[e] * .45).astype(np.uint8)
    return Image.fromarray(rgb).resize(tuple(size), Image.Resampling.LANCZOS)

def half(s, side=-1, axis='y'):
    box = cq.Solid.makeBox(80, 40, 80, cq.Vector(-40, -40 if side < 0 else 0, -40)) if axis == 'y' else cq.Solid.makeBox(40, 80, 80, cq.Vector(-40 if side < 0 else 0, -40, -40))
    return s.intersect(box)

def sheet(title, sub, panels, notes, out):
    W, H = 2400, 1740
    img = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(img)
    d.text((50, 30), title, font=F(46, True), fill=INK); d.text((50, 92), sub, font=F(24), fill=(70, 90, 105))
    pos = [(50, 150), (830, 150), (1610, 150), (50, 930), (830, 930)]
    for (img_p, cap, lines), (x, y) in zip(panels, pos):
        img.paste(img_p, (x, y + 40)); d.text((x, y), cap, font=F(26, True), fill=INK)
        for k, s in enumerate(lines): d.text((x + 10, y + 46 + 700 - 26 * (len(lines) - k)), s, font=F(19), fill=INK)
    x, y = 1610, 930
    d.text((x, y), "Key numbers (mm, estimates)", font=F(26, True), fill=INK)
    for k, s in enumerate(notes): d.text((x, y + 44 + 31 * k), s, font=F(20), fill=INK)
    d.text((50, H - 40), "Rendered from the exact V7 CAD (wedge.py). Not sliced in Bambu Studio, not printed. Stamp PLA (orange), handle PETG (teal); cut faces show the section.", font=F(19), fill=(90, 100, 110))
    img.save(out)

S = (740, 740)

def chart(size=S):
    W, H = size; img = Image.new("RGB", size, BG); d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = 90, 40, W - 30, H - 190
    ymax = 80
    d.rectangle((x0, y0, x1, y1), outline=(150, 160, 170))
    for v in range(0, ymax + 1, 20):
        y = y1 - (y1 - y0) * v / ymax; d.line((x0, y, x1, y), fill=(220, 226, 230)); d.text((x0 - 50, y - 10), f"{v}", font=F(18), fill=INK)
    for p in range(0, 46, 15):
        x = x0 + (x1 - x0) * p / 45; d.text((x - 12, y1 + 8), f"{p}°", font=F(18), fill=INK)
    d.text((x0 + 120, y1 + 36), "Twist from the entry position (stop at 45°)", font=F(20), fill=INK)
    d.text((10, y0 - 34), "Clamp, N (estimate)", font=F(20), fill=INK)
    for e, col, name in [(-0.10, (200, 70, 60), "tight print (−0.10)"), (0.0, (20, 120, 120), "nominal"), (0.15, (210, 150, 40), "loose print (+0.15)")]:
        pts = [(x0 + (x1 - x0) * p / 45, y1 - (y1 - y0) * min(clamp(p, e)[0], ymax) / ymax) for p in np.linspace(0, 45, 181)]
        d.line(pts, fill=col, width=5)
        d.text((pts[-1][0] - 250, pts[-1][1] - 30), f"{name}: {clamp(45, e)[0]:.0f} N", font=F(19, True), fill=col)
    return img


ws, wh = stamp(), handle_use()
entry = turned(wh, 45)
panels = [
    (view([(ws, PLA), (entry.translate((0, 0, 9)), PET)], (.55, -1, .7), 46, (0, 0, 6), S), "1  Exploded: enter on the diagonal",
     ["Lugs drop through the two windows with no force.", "Turn 45° one way: horizontal lock, against a stop.", "Turn 45° the other way: vertical lock (option)."]),
    (view([(ws, PLA)], (.25, -.45, 1), 46, (0, 0, -1), S), "2  Stamp recess from the back",
     ["Ø15.0, 2.5 deep, 45° countersunk mouth, open floor.", "Under each tab two ramps drop 0.36 from the window", "edge to the stop (4.0° slope, self-locking)."]),
    (view([(wh, PET)], (.3, -.5, -1), 30, (0, 0, 4), S), "3  Handle underside",
     ["Solid Ø13.0 stub, two 40° lugs to Ø14.6, 0.68 thick.", "Two 0.32 crush ribs per lug, one near each edge,", "so either turn direction tightens."]),
    (view([(half(ws, -1, 'x'), PLA), (half(wh, -1, 'x'), PET)], (1, 0, 0), 22, (0, 0, -0.5), S), "4  Section, locked horizontal",
     ["45° cone seat: handle edge flush at Ø15.", "The ramps pull the lugs down and the cone seat tight.", "0.38 floor gap left for bridge sag."]),
    (chart(), "5  The closer to 45°, the tighter",
     ["Ribs touch partway through the turn and crush more", "until the stop. Loose prints touch later, tight prints", "earlier; all three stop at 45°."]),
]
c = {e: clamp(45, e)[0] for e in (-0.10, 0.0, 0.15)}
sheet("Handle V7 WedgeLock · quarter-turn, progressive ramp", "Push in on the diagonal, turn 45° to a stop. It tightens continuously as you turn. Removable by turning back.", panels,
      ["Recess Ø15.0 × 2.5 deep, 1.5 web kept", "Grip top 15.1 above the stamp (V6.1: 18.7)", "Insertion: drops in, no force",
       f"Clamp at 45°: est. {c[0.15]:.0f} / {c[0.0]:.0f} / {c[-0.10]:.0f} N", "  (loose / nominal / tight print)", "Working band: about −0.10 to +0.15 mm",
       "Pull-off: est. 40-60 N (lug bending)", "Ramp 4.0° < friction: will not back off", "Handle: solid, no bridges or slots", "Stand-in slice: 18 min (V6.1: 48 min)"],
      str(ROOT / "docs/research/v7/wedge-sheet.png"))
print("ok")
