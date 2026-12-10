"""Independent checks of imported-artwork contours with shapely (GEOS), not the app's Clipper2 code."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from shapely.geometry import LinearRing, MultiPolygon, Polygon
from shapely.ops import unary_union


def load(path: Path) -> list[Polygon]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or data.get("units") != "mm" or not isinstance(data.get("regions"), list):
        raise ValueError(f"{path.name}: expected {{units: 'mm', regions: [...]}}")
    polys = []
    for g in data["regions"]:
        polys.append(Polygon(g["outer"], g["holes"]))
    return polys


def contour_area(path: Path) -> float:
    return float(unary_union(load(path)).area)


def contour_bounds(path: Path) -> tuple[float, float, float, float]:
    return tuple(float(v) for v in unary_union(load(path)).bounds)  # type: ignore[return-value]


def validate_contour(path: Path, expect: dict[str, Any], directory: Path) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
    checks: dict[str, dict[str, Any]] = {}

    def check(key: str, target: Any, observed: Any, passed: bool, **details: Any) -> None:
        checks[key] = {"expected": target, "actual": observed, "passed": bool(passed), **details}

    polys = load(path)
    union = unary_union(polys)
    total = sum(p.area for p in polys)
    minx, miny, maxx, maxy = union.bounds
    holes = sum(len(p.interiors) for p in polys)
    actual = {
        "regions": len(polys),
        "holes": holes,
        "area_mm2": round(union.area, 4),
        "size_mm": [round(maxx - minx, 4), round(maxy - miny, 4)],
    }
    invalid = [i for i, p in enumerate(polys) if not p.is_valid]
    check("valid_polygons", 0, len(invalid), not invalid)
    check("regions_disjoint", "overlap 0", round(total - union.area, 9), abs(total - union.area) <= 1e-6 * max(1.0, total))
    bad_orientation = sum(
        1 for p in polys
        if not LinearRing(p.exterior.coords).is_ccw or any(LinearRing(h.coords).is_ccw for h in p.interiors)
    )
    check("orientation", "outer CCW, holes CW", bad_orientation, bad_orientation == 0)
    if "longestMm" in expect:
        longest = max(maxx - minx, maxy - miny)
        tol = float(expect.get("sizeTol", 0.01))
        check("longest_side_mm", expect["longestMm"], round(longest, 5), abs(longest - expect["longestMm"]) <= tol, tolerance=tol)
    if "regions" in expect:
        check("region_count", expect["regions"], len(polys), len(polys) == expect["regions"])
    if "holes" in expect:
        check("hole_count", expect["holes"], holes, holes == expect["holes"])
    if "compareTo" in expect:
        other = unary_union(load(directory / expect["compareTo"]))
        iou = union.intersection(other).area / union.union(other).area
        check("iou_with_" + expect["compareTo"], f">= {expect['minIoU']}", round(iou, 5), iou >= expect["minIoU"])
    if "original" in expect:
        orig = load(directory / expect["original"])
        orig_union = unary_union(orig)
        # 1 µm tolerance: GEOS and Clipper2 round coincident edges differently (slivers ~0.00002 mm wide).
        lost = orig_union.difference(union.buffer(0.001, quad_segs=4)).area
        check("contains_original", "lost area < 1e-6 mm² (1 µm tolerance)", lost, lost < 1e-6)
        check("no_merges", len(orig), len(polys), len(orig) == len(polys))
        # Each original detail lies in exactly one result region.
        owner = []
        for o in orig:
            hits = [i for i, p in enumerate(polys) if p.intersection(o).area > 0.999 * o.area]
            owner.append(hits[0] if len(hits) == 1 else -1)
        check("one_owner_per_detail", "all", owner.count(-1), -1 not in owner)
        orig_holes = sum(len(p.interiors) for p in orig)
        check("holes_unchanged", orig_holes, holes, holes == orig_holes)
        # No counter closed: every original hole still has open area in the result.
        result_holes = unary_union([Polygon(h) for p in polys for h in p.interiors]) if holes else Polygon()
        closed = sum(1 for p in orig for h in p.interiors if Polygon(h).intersection(result_holes).area < 1e-6)
        check("counters_open", 0, closed, closed == 0)
        # Spacing between different details is never reduced below min(minimum gap, as drawn).
        g = float(expect["minGapMm"])
        worst = None
        for i in range(len(orig)):
            for j in range(i + 1, len(orig)):
                if owner[i] < 0 or owner[j] < 0 or owner[i] == owner[j]:
                    continue
                before = orig[i].distance(orig[j])
                after = polys[owner[i]].distance(polys[owner[j]])
                deficit = min(g, before) - after
                if worst is None or deficit > worst:
                    worst = deficit
        worst = 0.0 if worst is None else worst
        check("spacing_kept", "deficit <= 0.005 mm", round(worst, 5), worst <= 0.005)
        if "minWidthMm" in expect:
            w = float(expect["minWidthMm"])
            def thin(geom: Any) -> float:
                return geom.difference(geom.buffer(-w / 2 + 0.002, quad_segs=16).buffer(w / 2 - 0.002, quad_segs=16)).area
            t0, t1 = thin(orig_union), thin(union)
            actual["thin_area_before_mm2"] = round(t0, 4)
            actual["thin_area_after_mm2"] = round(t1, 4)
            check("thin_area_reduced", f"< {round(t0, 4)}", round(t1, 4), t1 < t0)
    return actual, checks


__all__ = ["validate_contour", "contour_area", "contour_bounds", "MultiPolygon"]
