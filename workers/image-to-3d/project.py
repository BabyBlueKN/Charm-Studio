"""Puts the owner's own picture onto a generated model's colours.

The shape models make a good shape, but their paint is invented: on a cartoon picture it came out
too dark (TRELLIS.2) or with a speckled face (Hunyuan3D-2 turbo paint), while Meshy's front looks
like the picture itself (2026-12-21, docs/research/IMAGE_TO_3D.md). Here the picture is laid onto
the surfaces that face the camera, as seen from the front, and optional back, left and right
pictures onto theirs. Surfaces no picture shows keep the model's own paint, recoloured by a
palette learnt where a picture is seen (each paint colour moves to the picture colour it stood for
there), so the back of the dress takes the dress's colour while keeping the folds the paint model
drew.

Only numpy, scipy and Pillow; runs on the CPU in seconds, so it is tested here without a GPU.

    python project.py model.glb front.png out.glb [--back back.png] [--left left.png] [--right right.png]

Views are orthographic, as the shape models see the picture. The model faces +Z or -Z (chosen by
which matches the picture better). "left" is the character's own left side: in that picture the
character faces the picture's left edge; in the "right" picture, its right edge.
"""
from __future__ import annotations

import io
import time

import numpy as np

VIEWS = ("front", "back", "left", "right")
MIN_OUTLINE = 0.6  # below this the picture does not fit the model and is not used
# An extra (drawn) view must fit about as well as a good front picture: on Belle the drawn sides
# fitted 0.79 and 0.81 and painted a second rose and a smeared face on the side (2026-12-21).
MIN_EXTRA_OUTLINE = 0.85


# ---------------------------------------------------------------- colour


_M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
_W = np.array([0.95047, 1.0, 1.08883])


def rgb_to_lab(rgb):
    """sRGB 0..1 to CIE Lab (D65)."""
    rgb = np.asarray(rgb, np.float64)
    linear = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    xyz = linear @ _M.T / _W
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def lab_to_rgb(lab):
    lab = np.asarray(lab, np.float64)
    fy = (lab[..., 0] + 16) / 116
    f = np.stack([fy + lab[..., 1] / 500, fy, fy - lab[..., 2] / 200], -1)
    xyz = np.where(f ** 3 > 0.008856, f ** 3, (f - 16 / 116) / 7.787) * _W
    linear = np.clip(xyz @ np.linalg.inv(_M).T, 0, 1)
    return np.where(linear <= 0.0031308, 12.92 * linear, 1.055 * linear ** (1 / 2.4) - 0.055)


# ---------------------------------------------------------------- rasteriser


def rasterize(tri, height: int, width: int, depth=None):
    """Triangles (N, 3, 2) in pixel coordinates (x right, y down; pixel centres at +0.5) to the
    nearest triangle per pixel: face index (-1 for none) and barycentric weights. Without depth
    every covered pixel takes one of its triangles. Vectorised by bounding-box size."""
    tri = np.asarray(tri, np.float64)
    lo = np.floor(tri.min(1) - 0.5).astype(np.int64) + 1
    hi = np.floor(tri.max(1) - 0.5).astype(np.int64)
    lo = np.maximum(lo, 0)
    hi[:, 0] = np.minimum(hi[:, 0], width - 1)
    hi[:, 1] = np.minimum(hi[:, 1], height - 1)
    span = (hi - lo + 1).max(1)
    valid = (hi >= lo).all(1)
    pixels, faces, weights, depths = [], [], [], []
    k = 1
    while valid.any() and k <= max(1, int(span[valid].max())) * 2:
        chosen = np.where(valid & (span <= k) & (span > k // 2))[0]
        if len(chosen):
            oy, ox = np.divmod(np.arange(k * k), k)
            step = max(1, 4_000_000 // (k * k))
            for start in range(0, len(chosen), step):
                idx = chosen[start:start + step]
                px = lo[idx, 0, None] + ox
                py = lo[idx, 1, None] + oy
                cx, cy = px + 0.5, py + 0.5
                a, b, c = tri[idx, 0], tri[idx, 1], tri[idx, 2]
                den = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1])
                safe = np.where(np.abs(den) < 1e-12, 1.0, den)[:, None]
                w0 = ((b[:, 1, None] - c[:, 1, None]) * (cx - c[:, 0, None]) + (c[:, 0, None] - b[:, 0, None]) * (cy - c[:, 1, None])) / safe
                w1 = ((c[:, 1, None] - a[:, 1, None]) * (cx - c[:, 0, None]) + (a[:, 0, None] - c[:, 0, None]) * (cy - c[:, 1, None])) / safe
                w2 = 1 - w0 - w1
                eps = -1e-5
                inside = ((w0 >= eps) & (w1 >= eps) & (w2 >= eps) & (px <= hi[idx, 0, None]) & (py <= hi[idx, 1, None])
                          & (np.abs(den) >= 1e-12)[:, None])
                rows, cols = np.nonzero(inside)
                if not len(rows):
                    continue
                f = idx[rows]
                pixels.append(py[rows, cols] * width + px[rows, cols])
                faces.append(f)
                w = np.stack([w0[rows, cols], w1[rows, cols], w2[rows, cols]], -1)
                weights.append(w.astype(np.float32))
                if depth is not None:
                    depths.append((w * depth[f]).sum(1))
        k *= 2
    face = np.full(height * width, -1, np.int64)
    bary = np.zeros((height * width, 3), np.float32)
    zbuf = np.full(height * width, np.inf, np.float64)
    if pixels:
        pixel = np.concatenate(pixels)
        z = np.concatenate(depths) if depth is not None else np.zeros(len(pixel))
        order = np.lexsort((z, pixel))
        pixel, keep = pixel[order], order
        first = np.ones(len(pixel), bool)
        first[1:] = pixel[1:] != pixel[:-1]
        pick = keep[first]
        face[pixel[first]] = np.concatenate(faces)[pick]
        bary[pixel[first]] = np.concatenate(weights)[pick]
        zbuf[pixel[first]] = z[pick]
    return face.reshape(height, width), bary.reshape(height, width, 3), zbuf.reshape(height, width)


# ---------------------------------------------------------------- views


def view_axes(direction):
    """Camera looking along `direction` with Y up: (right, up, direction) unit vectors."""
    d = np.asarray(direction, np.float64)
    d = d / np.linalg.norm(d)
    up = np.array([0.0, 1.0, 0.0])
    right = np.cross(d, up)
    right /= np.linalg.norm(right)
    return right, up, d


def view_directions(front):
    """Camera directions for each view, from the front one. The character's left side is on the
    viewer's right in the front picture."""
    right, _, d = view_axes(front)
    return {"front": d, "back": -d, "left": -right, "right": right}


def turned(direction, degrees: float):
    """`direction` turned about the vertical (Y) axis."""
    a = np.radians(degrees)
    x, y, z = np.asarray(direction, np.float64)
    return np.array([x * np.cos(a) + z * np.sin(a), y, -x * np.sin(a) + z * np.cos(a)])


def fit_turned(vertices, faces, direction, rgba, turns=range(-60, 61, 10)):
    """The best fit of an extra picture taken from somewhat round the side (a back three-quarter
    render, 2026-12-21): tries the camera turned about the vertical axis. Returns (direction, fit)."""
    best = (np.asarray(direction, np.float64), None)
    for degrees in turns:
        d = turned(direction, degrees)
        fitted = fit_view(vertices, faces, d, rgba)
        if fitted is not None and (best[1] is None or fitted[3] > best[1][3]):
            best = (d, fitted)
    return best


def to_image(points, direction):
    """World points to view coordinates: x right, y down, depth along the view."""
    right, up, d = view_axes(direction)
    return np.stack([points @ right, -(points @ up)], -1), points @ d


def without_lines(rgba, dark: float = 32.0, contrast: float = 14.0, width: float = 0.006):
    """The picture with its thin drawn lines (outlines, fold lines, hair strands) replaced by the
    colour beside them. A printer colours whole triangles, so a line thinner than a triangle prints
    as a row of dark specks (seen in the 3D Editor, 2026-12-21), and at figure sizes it is thinner
    than a nozzle anyway. A line is near black (L below `dark`) or clearly darker than what is
    around it (`contrast` in L below the local median: brown strands on brown hair); only the thin
    parts go, so dark areas wider than `width` of the picture's height (pupils) stay."""
    from scipy import ndimage

    rgba = np.array(rgba, np.float64)
    solid = rgba[..., 3] > 0.5
    light = rgb_to_lab(rgba[..., :3])[..., 0]
    # Local median lightness over about 3 % of the height, at a quarter size for speed.
    small = ndimage.zoom(np.where(solid, light, np.nan), 0.25, order=0)
    small = np.where(np.isnan(small), np.nanmedian(small), small)
    around = ndimage.median_filter(small, size=max(3, round(0.03 * small.shape[0])))
    around = ndimage.zoom(around, (light.shape[0] / around.shape[0], light.shape[1] / around.shape[1]), order=1)
    line = solid & ((light < dark) | (light < around - contrast))
    radius = max(1, round(width * rgba.shape[0] / 2))
    disk = np.hypot(*np.mgrid[-radius:radius + 1, -radius:radius + 1]) <= radius
    wide = ndimage.binary_opening(line, structure=disk)
    thin = ndimage.binary_dilation(line & ~wide, iterations=1) & solid & ~wide
    if not thin.any():
        return rgba
    keep = solid & ~thin
    _, (ri, ci) = ndimage.distance_transform_edt(~keep, return_indices=True)
    rgba[thin, :3] = rgba[ri, ci, :3][thin]
    return rgba


def picture_mask(rgba):
    return rgba[..., 3] > 0.5


def fit_view(vertices, faces, direction, rgba):
    """Scale and offset mapping view coordinates to the picture's pixels, so the model's outline
    best overlaps the picture's: start from the bounding boxes (same height, same centre), then a
    small search. Returns (scale, tx, ty, outline IoU)."""
    from scipy import ndimage

    mask = picture_mask(rgba)
    rows, cols = np.nonzero(mask)
    if not len(rows):
        return None
    xy, _ = to_image(vertices, direction)
    (qx0, qy0), (qx1, qy1) = xy.min(0), xy.max(0)
    py0, py1, px0, px1 = rows.min(), rows.max() + 1, cols.min(), cols.max() + 1
    scale = (py1 - py0) / max(qy1 - qy0, 1e-9)
    tx = (px0 + px1) / 2 - scale * (qx0 + qx1) / 2
    ty = py0 - scale * qy0
    # Compare outlines at about 256 pixels.
    shrink = 256 / max(mask.shape)
    h, w = max(1, round(mask.shape[0] * shrink)), max(1, round(mask.shape[1] * shrink))
    small = np.asarray(ndimage.zoom(mask.astype(np.float32), (h / mask.shape[0], w / mask.shape[1]), order=1) > 0.5)
    tri = (xy[faces] * scale + [tx, ty]) * shrink
    face, _, _ = rasterize(tri, h, w)
    model = face >= 0
    best = (float((model & small).sum() / max(1, (model | small).sum())), 1.0, 0.0, 0.0)
    cy, cx = (np.array(model.shape) - 1) / 2
    for s in np.linspace(0.94, 1.06, 7):
        for dy in np.linspace(-0.04, 0.04, 9) * h:
            for dx in np.linspace(-0.04, 0.04, 9) * w:
                # Model mask scaled by s about the centre and moved by (dx, dy).
                moved = ndimage.affine_transform(model.astype(np.float32), [1 / s, 1 / s],
                                                 offset=[cy - (cy + dy) / s, cx - (cx + dx) / s], order=0) > 0.5
                iou = float((moved & small).sum() / max(1, (moved | small).sum()))
                if iou > best[0]:
                    best = (iou, s, dx, dy)
    iou, s, dx, dy = best
    # Fold the search into the transform (picture pixels): p' = s (p - c) + c + d.
    c = np.array([cx, cy]) / shrink + 0.5 / shrink
    d = np.array([dx, dy]) / shrink
    scale2 = scale * s
    tx2, ty2 = s * (tx - c[0]) + c[0] + d[0], s * (ty - c[1]) + c[1] + d[1]
    return scale2, tx2, ty2, iou


def sample(image, x, y):
    """Bilinear sample of an (H, W, C) float image at pixel coordinates (centres at +0.5)."""
    h, w = image.shape[:2]
    x = np.clip(x - 0.5, 0, w - 1)
    y = np.clip(y - 0.5, 0, h - 1)
    x0, y0 = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    x1, y1 = np.minimum(x0 + 1, w - 1), np.minimum(y0 + 1, h - 1)
    fx, fy = (x - x0)[:, None], (y - y0)[:, None]
    return ((image[y0, x0] * (1 - fx) + image[y0, x1] * fx) * (1 - fy)
            + (image[y1, x0] * (1 - fx) + image[y1, x1] * fx) * fy)


# ---------------------------------------------------------------- texture


def texels(mesh, size):
    """For each texel of a (size, size) texture: covering face, 3D position and normal."""
    uv = np.asarray(mesh.visual.uv, np.float64)
    tri = np.stack([uv[:, 0] * size, (1 - uv[:, 1]) * size], -1)[mesh.faces]
    face, bary, _ = rasterize(tri, size, size)
    covered = face >= 0
    f, w = face[covered], bary[covered].astype(np.float64)
    corners = mesh.faces[f]
    position = (mesh.vertices[corners] * w[..., None]).sum(1)
    normal = (mesh.vertex_normals[corners] * w[..., None]).sum(1)
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-12)
    return covered, position, normal


def base_texture(mesh):
    """The model's own paint as a float RGB image, whatever material it came with."""
    from PIL import Image

    material = mesh.visual.material
    image = getattr(material, "baseColorTexture", None) or getattr(material, "image", None)
    if image is None:
        raise ValueError("The model has no colour texture")
    if not isinstance(image, Image.Image):
        image = Image.fromarray(np.asarray(image))
    return np.asarray(image.convert("RGB"), np.float64) / 255


def project_views(mesh, views: dict, size: int | None = None, lines: bool = False, smooth: bool = True) -> dict:
    """Lays the pictures in `views` (name -> RGBA float image 0..1; "front" needed) onto the
    mesh's texture. Changes mesh.visual in place; returns a report. Thin dark drawn lines are
    taken out first unless `lines` (see without_lines). `smooth` runs a median filter over the
    texture; leave it off for a texture made by paint_from, whose neighbouring squares belong to
    unrelated triangles."""
    from PIL import Image
    from scipy import ndimage

    began = time.monotonic()
    if "front" not in views:
        raise ValueError("A front picture is needed")
    unknown = set(views) - set(VIEWS)
    if unknown:
        raise ValueError("Unknown view: " + ", ".join(sorted(unknown)))
    if not lines:
        views = {name: without_lines(rgba) for name, rgba in views.items()}
    base = base_texture(mesh)
    size = size or base.shape[0]
    if base.shape[:2] != (size, size):
        base = np.asarray(Image.fromarray((base * 255).astype(np.uint8)).resize((size, size), Image.BILINEAR), np.float64) / 255
    vertices, faces = np.asarray(mesh.vertices, np.float64), np.asarray(mesh.faces)
    extent = float(np.linalg.norm(vertices.max(0) - vertices.min(0)))

    # Which way the model faces: +Z or -Z, by how well the front picture fits each.
    fits = {}
    for sign in (-1.0, 1.0):
        fits[sign] = fit_view(vertices, faces, [0.0, 0.0, sign], views["front"])
    report = {"views": {}}
    covered, position, normal = texels(mesh, size)
    base_texels = base.reshape(-1, 3)[covered.reshape(-1)]

    def colours_from(name, direction, fitted):
        scale, tx, ty, iou = fitted
        rgba = views[name]
        h, w = rgba.shape[:2]
        xy, depth = to_image(vertices, direction)
        _, _, zbuf = rasterize(xy[faces] * scale + [tx, ty], h, w, depth=depth[faces])
        txy, tdepth = to_image(position, direction)
        px, py = txy[:, 0] * scale + tx, txy[:, 1] * scale + ty
        ix = np.clip(px.astype(np.int64), 0, w - 1)
        iy = np.clip(py.astype(np.int64), 0, h - 1)
        # Nearest surface over a 3x3 neighbourhood, so texels on thin edges are not lost.
        near = ndimage.minimum_filter(zbuf, size=3)
        visible = tdepth <= near[iy, ix] + 0.01 * extent
        facing = -(normal @ np.asarray(direction, np.float64) / np.linalg.norm(direction))
        # Fade out towards the picture's outline: the drawn outline and any small misfit would
        # otherwise smear dark lines over the surfaces seen at a slant there.
        edge = ndimage.distance_transform_edt(picture_mask(rgba))
        fade = np.clip((edge[iy, ix] - 2) / max(4.0, 0.012 * h), 0, 1)
        inside = (px >= 0) & (px < w) & (py >= 0) & (py < h)
        # Full weight from about 53 degrees off square, none beyond about 75: stricter (from 60
        # degrees) paled the front of the curved face and rose on Belle (2026-12-21).
        weight = np.clip((facing - 0.25) / 0.35, 0, 1) ** 1.5 * fade * (visible & inside)
        colour = sample(rgba[..., :3], px, py)
        return colour, weight, iou

    # Pick the facing whose front colours also match the model's paint better.
    def colour_error(sign):
        fitted = fits[sign]
        if fitted is None:
            return np.inf
        colour, weight, _ = colours_from("front", [0.0, 0.0, sign], fitted)
        seen = weight > 0.5
        if not seen.any():
            return np.inf
        return float(np.abs(rgb_to_lab(colour[seen]) - rgb_to_lab(base_texels[seen])).mean())

    ious = {s: (f[3] if f else 0.0) for s, f in fits.items()}
    if abs(ious[-1.0] - ious[1.0]) > 0.03:
        front_sign = max(ious, key=ious.get)
    else:
        front_sign = min((-1.0, 1.0), key=colour_error)
    directions = view_directions([0.0, 0.0, front_sign])
    total = np.zeros(len(position))
    summed = np.zeros((len(position), 3))
    mixed = np.zeros(len(position))
    front_weight = None
    views = {"front": views["front"], **{k: v for k, v in views.items() if k != "front"}}  # front first
    for name, rgba in views.items():
        direction = directions[name]
        turn = 0
        if name == "front":
            fitted = fits[front_sign]
        else:
            fitted = fit_view(vertices, faces, direction, rgba)
            if fitted is None or fitted[3] < MIN_EXTRA_OUTLINE:
                # Not taken straight on: find how far round the camera was.
                turned_direction, turned_fit = fit_turned(vertices, faces, direction, rgba)
                if turned_fit is not None and (fitted is None or turned_fit[3] > fitted[3]):
                    turn = int(round(np.degrees(np.arctan2(np.cross(direction, turned_direction)[1],
                                                           np.dot(direction, turned_direction)))))
                    direction, fitted = turned_direction, turned_fit
        if fitted is None or fitted[3] < (MIN_OUTLINE if name == "front" else MIN_EXTRA_OUTLINE):
            report["views"][name] = {"used": False, "outline": round(fitted[3], 4) if fitted else 0.0}
            continue
        colour, weight, iou = colours_from(name, direction, fitted)
        if name == "front":
            front_weight = weight
        elif front_weight is not None:
            # The owner's own picture wins wherever it sees the surface well: drawn extra views
            # never match it exactly (a second rose appeared on the front in the 2026-12-21 test).
            weight = weight * np.clip(1 - 1.5 * front_weight, 0, 1)
        # Mix by weight to the 4th power: where two pictures both see a surface, the one facing it
        # more squarely wins, so lines drawn a little differently in each do not show twice.
        mix = weight ** 4
        summed += colour * mix[:, None]
        mixed += mix
        total += weight
        report["views"][name] = {"used": True, "outline": round(iou, 4), "share": round(float((weight > 0.5).mean()), 4)}
        if turn:
            report["views"][name]["turnedDegrees"] = turn
    report["facing"] = "+Z" if front_sign > 0 else "-Z"
    if not total.any():
        report["projected"] = False
        report["seconds"] = round(time.monotonic() - began, 2)
        return report

    projected = summed / np.maximum(mixed, 1e-12)[:, None]
    confidence = np.clip(total / 0.6, 0, 1)
    # Surfaces no picture shows keep the model's own paint, recoloured by a palette learnt where a
    # picture is seen: the paint's colours are grouped, and each group moves by how far the
    # picture's colours are from the paint's there (so dark generated hair becomes the picture's
    # hair colour everywhere). By colour only, never by place, so one part's colour cannot spread
    # onto its neighbour (measured 2026-12-21: spreading by place left skin and hair wedges on
    # the back).
    base_lab = rgb_to_lab(base_texels)
    seen = confidence > 0.9
    filled = base_texels
    if seen.sum() > 100:
        filled = lab_to_rgb(base_lab + palette_shift(base_lab[seen], rgb_to_lab(projected[seen]), base_lab))
    final = projected * confidence[:, None] + filled * (1 - confidence[:, None])

    out = base.copy().reshape(-1, 3)
    out[covered.reshape(-1)] = final
    out = out.reshape(size, size, 3)
    # Fill every unused texel with the nearest used colour, so the smaller texture levels a viewer
    # blends at a distance do not pull in the old paint or black between UV islands.
    _, (ri, ci) = ndimage.distance_transform_edt(~covered, return_indices=True)
    out[~covered] = out[ri, ci][~covered]
    if not lines and smooth:
        # A printer (and the 3D Editor) gives each triangle the colour at its centre, so a line a
        # few texels wide in the paint becomes a row of dark triangles; a 5-texel median removes
        # such lines (also those the paint model drew) and keeps the colour areas.
        out = np.stack([ndimage.median_filter(out[..., c], size=5) for c in range(3)], -1)
    image = Image.fromarray((np.clip(out, 0, 1) * 255).round().astype(np.uint8), "RGB")
    set_texture(mesh, image)
    report.update({"projected": True, "seen": round(float(seen.mean()), 4), "textureSize": size,
                   "seconds": round(time.monotonic() - began, 2)})
    return report


def palette_shift(seen_base, seen_picture, base, groups: int = 12, spread: float = 12.0):
    """Lab shift for every colour in `base`: k-means groups of the paint's colours where the
    picture is seen, each with its mean (picture - paint); every colour takes a soft mix of the
    groups whose paint colour is nearest."""
    rng = np.random.default_rng(0)
    sample_idx = rng.choice(len(seen_base), min(len(seen_base), 50_000), replace=False)
    points, target = seen_base[sample_idx], seen_picture[sample_idx]
    centres = points[rng.choice(len(points), min(groups, len(points)), replace=False)]
    for _ in range(20):
        label = np.argmin(((points[:, None] - centres[None]) ** 2).sum(-1), 1)
        for g in range(len(centres)):
            if (label == g).any():
                centres[g] = points[label == g].mean(0)
    used = [g for g in range(len(centres)) if (label == g).any()]  # a one-colour paint has one group
    shifts = np.stack([(target[label == g] - points[label == g]).mean(0) for g in used])
    centres = centres[used]
    out = np.empty_like(base)
    for start in range(0, len(base), 500_000):
        part = base[start:start + 500_000]
        d2 = ((part[:, None] - centres[None]) ** 2).sum(-1)
        w = np.exp(-(d2 - d2.min(1, keepdims=True)) / (2 * spread ** 2))
        out[start:start + 500_000] = (w[..., None] * shifts[None]).sum(1) / w.sum(1, keepdims=True)
    return out


def split_where_colours_change(mesh, limit: int = 1_200_000, rounds: int = 3, change: float = 8.0):
    """Splits each triangle whose texture holds more than one colour (Lab range above `change`)
    into four, up to `rounds` times and `limit` triangles. The 3D Editor and a multi-colour printer
    give each triangle one colour, so a colour edge drawn across big triangles prints as a jagged
    row; smaller triangles there follow it (Meshy's models have about 730k). The shape does not
    change: new corners lie on the old triangles. Returns the new mesh."""
    from PIL import Image

    material = mesh.visual.material
    for _ in range(rounds):
        texture = base_texture(mesh)
        size = texture.shape[0]
        uv = np.asarray(mesh.visual.uv, np.float64)
        tri = np.stack([uv[:, 0] * texture.shape[1], (1 - uv[:, 1]) * size], -1)[mesh.faces]
        face, _, _ = rasterize(tri, size, texture.shape[1])
        covered = face >= 0
        f = face[covered]
        lab = rgb_to_lab(texture[covered])
        spread = np.zeros(len(mesh.faces))
        for c in range(3):
            high = np.full(len(mesh.faces), -np.inf)
            low = np.full(len(mesh.faces), np.inf)
            np.maximum.at(high, f, lab[:, c])
            np.minimum.at(low, f, lab[:, c])
            spread = np.maximum(spread, np.where(np.isfinite(high), high - low, 0))
        chosen = np.nonzero(spread > change)[0]
        room = (limit - len(mesh.faces)) // 3
        if not len(chosen) or room <= 0:
            break
        if len(chosen) > room:
            chosen = chosen[np.argsort(-spread[chosen])[:room]]
        mesh = mesh.subdivide(face_index=chosen)
        mesh.visual.material = material
    return mesh


def paint_from(shape, painted, size: int = 4096, cell: int = 6):
    """`shape` (a mesh with no colours, such as Direct3D-V3's) with a texture holding, for each
    triangle, the colour of the nearest surface of `painted` (another model of the same picture,
    such as TRELLIS.2's): a starting paint for project_views. The two are lined up by their
    bounding boxes. Each triangle gets its own small square of the texture (two triangles per
    `cell`-texel square), so no UV unwrapping is needed: the 3D Editor and a printer give each
    triangle one colour anyway. Returns the textured mesh (corners are no longer shared)."""
    import trimesh
    from PIL import Image
    from scipy.spatial import cKDTree

    faces = np.asarray(shape.faces)
    columns = size // cell
    if len(faces) > 2 * columns * columns:
        raise ValueError("Too many triangles for one texture: lower the triangle count")

    def lined_up(mesh, points):
        low, high = mesh.bounds
        return (points - (low + high) / 2) / (high - low)[1]

    covered, position, _ = texels(painted, base_texture(painted).shape[0])
    colours = base_texture(painted).reshape(-1, 3)[covered.reshape(-1)]
    tree = cKDTree(lined_up(painted, position))
    centres = shape.vertices[faces].mean(1)
    _, nearest = tree.query(lined_up(shape, centres), workers=-1)
    face_colour = colours[nearest]

    index = np.arange(len(faces))
    square, upper = index // 2, index % 2
    x0 = (square % columns) * cell
    y0 = (square // columns) * cell
    inset = 0.5
    lo, hi = inset, cell - inset
    # Lower-left triangle of the square, or upper-right; pixel corners, then to UV (v up).
    corners_a = np.array([[lo, hi - 1], [hi - 1, lo], [lo, lo]])
    corners_b = np.array([[hi, lo + 1], [lo + 1, hi], [hi, hi]])
    px = np.where(upper[:, None, None] == 1, corners_b[None], corners_a[None]) + np.stack([x0, y0], -1)[:, None, :]
    uv = np.stack([px[..., 0] / size, 1 - px[..., 1] / size], -1).reshape(-1, 2)
    vertices = shape.vertices[faces].reshape(-1, 3)
    # Keep the smooth shading of the shared corners (split corners alone shade as flat facets).
    normals = np.asarray(shape.vertex_normals)[faces].reshape(-1, 3)
    out = trimesh.Trimesh(vertices, np.arange(len(faces) * 3).reshape(-1, 3), vertex_normals=normals, process=False)
    # Fill squares: each triangle paints the texels whose centres it holds.
    image = np.zeros((size, size, 3))
    for k in range(cell):
        for j in range(cell):
            upper_texel = (j + 0.5) + (k + 0.5) > cell
            chosen = upper == int(upper_texel)
            image[y0[chosen] + k, x0[chosen] + j] = face_colour[chosen]
    from trimesh.visual.material import PBRMaterial
    from trimesh.visual.texture import TextureVisuals
    out.visual = TextureVisuals(uv=uv, material=PBRMaterial(
        baseColorTexture=Image.fromarray((image * 255).round().astype(np.uint8)), metallicFactor=0.0, roughnessFactor=0.9))
    return out


def set_texture(mesh, image):
    """The new colours as a plain, matte material (the generated metal look made the colours dark)."""
    from trimesh.visual.material import PBRMaterial
    from trimesh.visual.texture import TextureVisuals

    material = PBRMaterial(baseColorTexture=image, metallicFactor=0.0, roughnessFactor=0.9, doubleSided=False)
    mesh.visual = TextureVisuals(uv=mesh.visual.uv, material=material)


def to_rgba(picture) -> np.ndarray:
    """A PIL picture (with transparency where there is no subject) as a float RGBA array."""
    return np.asarray(picture.convert("RGBA"), np.float64) / 255


def load_mesh(path_or_bytes):
    """A GLB with one textured mesh, node transforms applied."""
    import trimesh

    source = io.BytesIO(path_or_bytes) if isinstance(path_or_bytes, (bytes, bytearray)) else path_or_bytes
    scene = trimesh.load(source, file_type="glb", force="scene")
    if len(scene.geometry) != 1:
        raise ValueError("Expected one mesh in the model")
    node = scene.graph.nodes_geometry[0]
    transform, name = scene.graph[node]
    mesh = scene.geometry[name].copy()
    mesh.apply_transform(transform)
    return mesh


def main(argv=None):
    import argparse
    import json

    from PIL import Image

    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("model")
    parser.add_argument("front")
    parser.add_argument("out")
    for name in ("back", "left", "right"):
        parser.add_argument("--" + name)
    parser.add_argument("--lines", action="store_true", help="keep the picture's thin drawn lines")
    parser.add_argument("--no-split", action="store_true", help="keep the triangles as they are")
    parser.add_argument("--paint-from", help="a coloured model of the same picture, for a model with no colours")
    args = parser.parse_args(argv)
    mesh = load_mesh(args.model)
    if args.paint_from:
        mesh = paint_from(mesh, load_mesh(args.paint_from))
    views = {"front": to_rgba(Image.open(args.front))}
    for name in ("back", "left", "right"):
        if getattr(args, name):
            views[name] = to_rgba(Image.open(getattr(args, name)))
    report = project_views(mesh, views, lines=args.lines, smooth=not args.paint_from)
    if report["projected"] and not args.no_split:
        began = time.monotonic()
        mesh = split_where_colours_change(mesh)
        report["splitSeconds"] = round(time.monotonic() - began, 2)
    report["triangles"] = int(len(mesh.faces))
    mesh.export(args.out, file_type="glb")
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
