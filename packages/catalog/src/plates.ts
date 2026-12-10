import type { PrinterModel, Point2 } from './types';

/** Axis-aligned rectangle (mm). */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const w = (r: Rect) => r.x1 - r.x0;
const h = (r: Rect) => r.y1 - r.y0;
const bbox = (pts: readonly Point2[]): Rect => ({
  x0: Math.min(...pts.map((p) => p[0])),
  y0: Math.min(...pts.map((p) => p[1])),
  x1: Math.max(...pts.map((p) => p[0])),
  y1: Math.max(...pts.map((p) => p[1])),
});
const intersect = (a: Rect, b: Rect): Rect => ({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) });
const overlaps = (a: Rect, b: Rect, eps = 1e-9) => a.x0 < b.x1 - eps && b.x0 < a.x1 - eps && a.y0 < b.y1 - eps && b.y0 < a.y1 - eps;
const contains = (outer: Rect, inner: Rect, eps = 1e-6) => inner.x0 >= outer.x0 - eps && inner.y0 >= outer.y0 - eps && inner.x1 <= outer.x1 + eps && inner.y1 <= outer.y1 + eps;

/**
 * Plate geometry in project (world) coordinates. Plate 0 is centred on the origin (where the
 * viewport has always drawn it); further plates sit in a row along +X. Printer coordinates have
 * their origin at the bed's front-left corner (Bambu Studio's convention).
 */
export interface PlateGeometry {
  widthMm: number;
  depthMm: number;
  heightMm: number;
  /** Distance between neighbouring plate centres. */
  pitchMm: number;
  /** Bed rectangle in printer coordinates. */
  bed: Rect;
  /** Excluded zones in printer coordinates. */
  excluded: Rect[];
  /** Reachable area and height per extruder, printer coordinates. */
  extruders: { area: Rect; heightMm: number }[];
}

export function plateGeometry(model: PrinterModel | null, fallback: { width: number; depth: number; height: number }, gapRatio: number): PlateGeometry {
  if (!model) {
    const bed = { x0: 0, y0: 0, x1: fallback.width, y1: fallback.depth };
    return { widthMm: fallback.width, depthMm: fallback.depth, heightMm: fallback.height, pitchMm: fallback.width * (1 + gapRatio), bed, excluded: [], extruders: [{ area: bed, heightMm: fallback.height }] };
  }
  const bed = bbox(model.bed.area);
  return {
    widthMm: w(bed),
    depthMm: h(bed),
    heightMm: model.bed.heightMm,
    pitchMm: w(bed) * (1 + gapRatio),
    bed,
    excluded: model.bed.excluded.map(bbox),
    extruders: model.extruders.map((e) => ({ area: e.printableArea.length ? bbox(e.printableArea) : bed, heightMm: e.printableHeightMm })),
  };
}

/** World rectangle of plate k. */
export function plateRect(g: PlateGeometry, k: number): Rect {
  const cx = k * g.pitchMm;
  return { x0: cx - g.widthMm / 2, y0: -g.depthMm / 2, x1: cx + g.widthMm / 2, y1: g.depthMm / 2 };
}

/** World → printer coordinates on plate k (and back). */
export const toPrinter = (g: PlateGeometry, k: number, x: number, y: number): Point2 => {
  const r = plateRect(g, k);
  return [x - r.x0 + g.bed.x0, y - r.y0 + g.bed.y0];
};
export const toWorld = (g: PlateGeometry, k: number, x: number, y: number): Point2 => {
  const r = plateRect(g, k);
  return [x - g.bed.x0 + r.x0, y - g.bed.y0 + r.y0];
};

/** Plate whose rectangle holds the footprint's centre, or -1. */
export function plateIndexOf(g: PlateGeometry, footprint: Rect, plateCount: number): number {
  const cx = (footprint.x0 + footprint.x1) / 2;
  const cy = (footprint.y0 + footprint.y1) / 2;
  const k = Math.round(cx / g.pitchMm) + 0; // + 0 turns -0 into 0
  if (k < 0 || k >= plateCount) return -1;
  return contains(plateRect(g, k), { x0: cx, y0: cy, x1: cx, y1: cy }) ? k : -1;
}

/** Area (printer coordinates) and height every extruder in `used` can reach. */
export function usableArea(g: PlateGeometry, used: readonly number[]): { area: Rect; heightMm: number } {
  const list = used.length ? used.map((i) => g.extruders[i] ?? g.extruders[0]!) : [g.extruders[0]!];
  let area = intersect(g.bed, list[0]!.area);
  for (const e of list.slice(1)) area = intersect(area, e.area);
  return { area, heightMm: Math.min(g.heightMm, ...list.map((e) => e.heightMm)) };
}

export interface PartFootprint {
  id: string;
  /** Exact world bounds of the part. */
  min: [number, number, number];
  max: [number, number, number];
  /** Extruders the part's filament may use. */
  extruders: number[];
}

export interface PlacementIssue {
  id: string;
  plate: number;
  code: 'off-plate' | 'outside-area' | 'excluded-zone' | 'too-tall' | 'below-plate';
  message: string;
}

/** Check that every part lies on a plate, inside the area its extruders reach, and fits in height. */
export function checkPlacement(g: PlateGeometry, plateCount: number, parts: readonly PartFootprint[], usedOnPlate: (plate: number) => number[], names: (id: string) => string): PlacementIssue[] {
  const out: PlacementIssue[] = [];
  for (const p of parts) {
    const fp: Rect = { x0: p.min[0], y0: p.min[1], x1: p.max[0], y1: p.max[1] };
    const k = plateIndexOf(g, fp, plateCount);
    const name = names(p.id);
    if (k < 0) {
      out.push({ id: p.id, plate: -1, code: 'off-plate', message: `${name} is not on a plate.` });
      continue;
    }
    const { area, heightMm } = usableArea(g, usedOnPlate(k));
    const [ax, ay] = toPrinter(g, k, fp.x0, fp.y0);
    const local: Rect = { x0: ax, y0: ay, x1: ax + w(fp), y1: ay + h(fp) };
    if (!contains(area, local)) out.push({ id: p.id, plate: k, code: 'outside-area', message: `${name} reaches outside the printable area of plate ${k + 1}.` });
    else if (g.excluded.some((e) => overlaps(e, local))) out.push({ id: p.id, plate: k, code: 'excluded-zone', message: `${name} is in an area of plate ${k + 1} the printer keeps clear.` });
    if (p.max[2] - Math.max(0, p.min[2]) > heightMm + 1e-6) out.push({ id: p.id, plate: k, code: 'too-tall', message: `${name} is ${(p.max[2] - p.min[2]).toFixed(2)} mm tall; this printer prints up to ${heightMm} mm here.` });
    if (p.min[2] < -1e-3) out.push({ id: p.id, plate: k, code: 'below-plate', message: `${name} goes ${(-p.min[2]).toFixed(2)} mm below the plate.` });
  }
  return out;
}

// ---------------------------------------------------------------- Arrangement (MaxRects, best short side fit)

class MaxRects {
  free: Rect[];
  constructor(bin: Rect) {
    this.free = [bin];
  }
  find(width: number, depth: number): Rect | null {
    let best: Rect | null = null;
    let bestShort = Infinity;
    let bestLong = Infinity;
    for (const f of this.free) {
      if (w(f) + 1e-9 < width || h(f) + 1e-9 < depth) continue;
      const short = Math.min(w(f) - width, h(f) - depth);
      const long = Math.max(w(f) - width, h(f) - depth);
      if (short < bestShort || (short === bestShort && long < bestLong)) {
        best = { x0: f.x0, y0: f.y0, x1: f.x0 + width, y1: f.y0 + depth };
        bestShort = short;
        bestLong = long;
      }
    }
    return best;
  }
  occupy(r: Rect): void {
    const next: Rect[] = [];
    for (const f of this.free) {
      if (!overlaps(f, r)) {
        next.push(f);
        continue;
      }
      if (r.x0 > f.x0) next.push({ ...f, x1: r.x0 });
      if (r.x1 < f.x1) next.push({ ...f, x0: r.x1 });
      if (r.y0 > f.y0) next.push({ ...f, y1: r.y0 });
      if (r.y1 < f.y1) next.push({ ...f, y0: r.y1 });
    }
    this.free = next.filter((a, i) => w(a) > 1e-9 && h(a) > 1e-9 && !next.some((b, j) => j !== i && contains(b, a, 0) && (!contains(a, b, 0) || j < i)));
  }
}

export interface ArrangeOptions {
  spacingMm: number;
  edgeMarginMm: number;
  /** Most plates the arrangement may use. */
  maxPlates: number;
  /** Plates already in the project (the arrangement may add more, up to maxPlates). */
  plateCount: number;
}

export interface ArrangeResult {
  /** World XY offset to add to each moved part. */
  moves: { id: string; dx: number; dy: number; plate: number }[];
  plateCount: number;
  /** Parts larger than the usable area of a plate, left where they were. */
  tooLarge: string[];
  /** Parts that would fit but found no room within maxPlates, left where they were. */
  noRoom: string[];
}

/**
 * Pack parts onto plates by their exact XY footprints (no rotation), largest first, keeping
 * `spacingMm` between parts and `edgeMarginMm` from the edge of the area their extruders reach.
 * `fixed` parts (locked) stay and are packed around. A plate that holds a single group of parts
 * gets it centred in the usable area.
 */
export function arrange(g: PlateGeometry, parts: readonly PartFootprint[], fixed: readonly PartFootprint[], o: ArrangeOptions): ArrangeResult {
  const half = o.spacingMm / 2;
  const usable = usableArea(g, [...new Set(parts.flatMap((p) => p.extruders))]).area;
  const inner: Rect = { x0: usable.x0 + o.edgeMarginMm - half, y0: usable.y0 + o.edgeMarginMm - half, x1: usable.x1 - o.edgeMarginMm + half, y1: usable.y1 - o.edgeMarginMm + half };
  const bins: { packer: MaxRects; placed: { id: string; r: Rect; k: number }[]; hasFixed: boolean }[] = [];
  const bin = (k: number) => {
    while (bins.length <= k) {
      const packer = new MaxRects(inner);
      for (const e of g.excluded) packer.occupy({ x0: e.x0 - half, y0: e.y0 - half, x1: e.x1 + half, y1: e.y1 + half });
      bins.push({ packer, placed: [], hasFixed: false });
    }
    return bins[k]!;
  };
  for (const f of fixed) {
    const fp: Rect = { x0: f.min[0], y0: f.min[1], x1: f.max[0], y1: f.max[1] };
    const k = plateIndexOf(g, fp, o.maxPlates);
    if (k < 0) continue;
    const [x, y] = toPrinter(g, k, fp.x0, fp.y0);
    const b = bin(k);
    b.packer.occupy({ x0: x - half, y0: y - half, x1: x + w(fp) + half, y1: y + h(fp) + half });
    b.hasFixed = true;
  }
  const order = [...parts].sort((a, b) => Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]) - Math.max(a.max[0] - a.min[0], a.max[1] - a.min[1]) || (b.max[0] - b.min[0]) * (b.max[1] - b.min[1]) - (a.max[0] - a.min[0]) * (a.max[1] - a.min[1]));
  const tooLarge: string[] = [];
  const noRoom: string[] = [];
  for (const p of order) {
    const pw = p.max[0] - p.min[0] + o.spacingMm;
    const pd = p.max[1] - p.min[1] + o.spacingMm;
    if (pw > w(inner) + 1e-9 || pd > h(inner) + 1e-9) {
      tooLarge.push(p.id);
      continue;
    }
    let done = false;
    for (let k = 0; k < o.maxPlates && !done; k++) {
      const b = bin(k);
      const r = b.packer.find(pw, pd);
      if (!r) continue;
      b.packer.occupy(r);
      b.placed.push({ id: p.id, r, k });
      done = true;
    }
    if (!done) noRoom.push(p.id);
  }
  const moves: ArrangeResult['moves'] = [];
  bins.forEach((b, k) => {
    let sx = 0;
    let sy = 0;
    if (b.placed.length && !b.hasFixed && g.excluded.length === 0) {
      const x0 = Math.min(...b.placed.map((q) => q.r.x0)) + half;
      const x1 = Math.max(...b.placed.map((q) => q.r.x1)) - half;
      const y0 = Math.min(...b.placed.map((q) => q.r.y0)) + half;
      const y1 = Math.max(...b.placed.map((q) => q.r.y1)) - half;
      sx = (usable.x0 + usable.x1) / 2 - (x0 + x1) / 2;
      sy = (usable.y0 + usable.y1) / 2 - (y0 + y1) / 2;
    }
    for (const q of b.placed) {
      const p = parts.find((x) => x.id === q.id)!;
      const [wx, wy] = toWorld(g, k, q.r.x0 + half + sx, q.r.y0 + half + sy);
      moves.push({ id: p.id, dx: wx - p.min[0], dy: wy - p.min[1], plate: k });
    }
  });
  const used = Math.max(0, ...moves.map((m) => m.plate + 1), ...fixed.map((f) => plateIndexOf(g, { x0: f.min[0], y0: f.min[1], x1: f.max[0], y1: f.max[1] }, o.maxPlates) + 1));
  return { moves, plateCount: Math.max(o.plateCount, used, 1), tooLarge, noRoom };
}

// ---------------------------------------------------------------- Make room (local, minimal moves)

export interface MakeRoomOptions {
  spacingMm: number;
  edgeMarginMm: number;
  plateCount: number;
  /** Search step for new positions (mm). */
  stepMm?: number;
}

export interface MakeRoomResult {
  moves: { id: string; dx: number; dy: number; plate: number }[];
  /** Parts that overlap an anchor but found no free spot on their plate; left in place. */
  noRoom: string[];
}

/**
 * Parts whose outline changed in place (`anchors`, e.g. a stamp given a new backing shape) keep
 * their position; any unlocked part they now overlap moves the shortest distance, on its own
 * plate, to a spot that keeps `spacingMm` from every other part and stays inside the area its
 * extruders reach. Parts that do not overlap an anchor are never moved, even when they sit
 * closer than the spacing (the user may have put them there).
 */
export function makeRoom(g: PlateGeometry, parts: readonly PartFootprint[], anchors: ReadonlySet<string>, locked: ReadonlySet<string>, o: MakeRoomOptions): MakeRoomResult {
  const rectOf = (p: PartFootprint): Rect => ({ x0: p.min[0], y0: p.min[1], x1: p.max[0], y1: p.max[1] });
  const anchorRects = parts.filter((p) => anchors.has(p.id)).map(rectOf);
  const movers = parts
    .filter((p) => !anchors.has(p.id) && !locked.has(p.id) && anchorRects.some((a) => overlaps(a, rectOf(p), 1e-6)))
    // Largest first: small parts find gaps more easily.
    .sort((a, b) => w(rectOf(b)) * h(rectOf(b)) - w(rectOf(a)) * h(rectOf(a)));
  const placed = new Map<string, Rect>(parts.filter((p) => !movers.includes(p)).map((p) => [p.id, rectOf(p)]));
  const moves: MakeRoomResult['moves'] = [];
  const noRoom: string[] = [];
  for (const p of movers) {
    const r = rectOf(p);
    const k = plateIndexOf(g, r, o.plateCount);
    if (k < 0) {
      noRoom.push(p.id);
      continue;
    }
    const best = nearestFreeSpot(g, k, r, p.extruders, [...placed.values()], o);
    if (!best) {
      noRoom.push(p.id);
      placed.set(p.id, r);
      continue;
    }
    placed.set(p.id, { x0: best.x, y0: best.y, x1: best.x + w(r), y1: best.y + h(r) });
    moves.push({ id: p.id, dx: best.x - r.x0, dy: best.y - r.y0, plate: k });
  }
  return { moves, noRoom };
}

/**
 * The free spot on plate k nearest to `r` (same size) that keeps `spacingMm` from every placed
 * rectangle and stays inside the area the part's extruders reach, or null.
 */
function nearestFreeSpot(g: PlateGeometry, k: number, r: Rect, extruders: readonly number[], placed: readonly Rect[], o: MakeRoomOptions): { x: number; y: number; d: number } | null {
  const step = o.stepMm ?? 1;
  const s = o.spacingMm;
  const { area } = usableArea(g, extruders);
  const [ax0, ay0] = toWorld(g, k, area.x0 + o.edgeMarginMm, area.y0 + o.edgeMarginMm);
  const [ax1, ay1] = toWorld(g, k, area.x1 - o.edgeMarginMm, area.y1 - o.edgeMarginMm);
  const blocked = [
    ...placed.map((q) => ({ x0: q.x0 - s, y0: q.y0 - s, x1: q.x1 + s, y1: q.y1 + s })),
    ...g.excluded.map((e) => {
      const [x0, y0] = toWorld(g, k, e.x0, e.y0);
      const [x1, y1] = toWorld(g, k, e.x1, e.y1);
      return { x0, y0, x1, y1 };
    }),
  ];
  const pw = w(r), ph = h(r);
  if (pw > ax1 - ax0 + 1e-9 || ph > ay1 - ay0 + 1e-9) return null;
  // Candidates on a grid through the current position (clamped into the plate), plus positions flush with each obstacle.
  const cx = Math.min(Math.max(r.x0, ax0), ax1 - pw), cy = Math.min(Math.max(r.y0, ay0), ay1 - ph);
  const xs = new Set<number>([ax0, ax1 - pw]), ys = new Set<number>([ay0, ay1 - ph]);
  for (let x = cx; x >= ax0 - 1e-9; x -= step) xs.add(x);
  for (let x = cx + step; x + pw <= ax1 + 1e-9; x += step) xs.add(x);
  for (let y = cy; y >= ay0 - 1e-9; y -= step) ys.add(y);
  for (let y = cy + step; y + ph <= ay1 + 1e-9; y += step) ys.add(y);
  for (const b of blocked) {
    xs.add(b.x1);
    xs.add(b.x0 - pw);
    ys.add(b.y1);
    ys.add(b.y0 - ph);
  }
  let best: { x: number; y: number; d: number } | null = null;
  for (const x of xs) {
    if (x < ax0 - 1e-9 || x + pw > ax1 + 1e-9) continue;
    for (const y of ys) {
      if (y < ay0 - 1e-9 || y + ph > ay1 + 1e-9) continue;
      const d = Math.hypot(x - r.x0, y - r.y0);
      if (best && d >= best.d) continue;
      const c: Rect = { x0: x, y0: y, x1: x + pw, y1: y + ph };
      if (blocked.some((b) => overlaps(b, c, 1e-6))) continue;
      best = { x, y, d };
    }
  }
  return best;
}

/**
 * Newly added parts (`place`) that are off every plate, or overlap another part, move to the
 * nearest free spot on any existing plate (largest first). Every other part stays where it is.
 * Parts with no free spot anywhere are reported in `noRoom` and left in place.
 */
export function placeParts(g: PlateGeometry, parts: readonly PartFootprint[], place: ReadonlySet<string>, locked: ReadonlySet<string>, o: MakeRoomOptions): MakeRoomResult {
  const rectOf = (p: PartFootprint): Rect => ({ x0: p.min[0], y0: p.min[1], x1: p.max[0], y1: p.max[1] });
  const fixed = parts.filter((p) => !place.has(p.id) || locked.has(p.id));
  const placed: Rect[] = fixed.map(rectOf);
  const todo = parts.filter((p) => place.has(p.id) && !locked.has(p.id)).sort((a, b) => w(rectOf(b)) * h(rectOf(b)) - w(rectOf(a)) * h(rectOf(a)));
  const moves: MakeRoomResult['moves'] = [];
  const noRoom: string[] = [];
  const s = o.spacingMm;
  for (const p of todo) {
    const r = rectOf(p);
    const k0 = plateIndexOf(g, r, o.plateCount);
    if (k0 >= 0) {
      const { area } = usableArea(g, p.extruders);
      const [ax0, ay0] = toWorld(g, k0, area.x0 + o.edgeMarginMm, area.y0 + o.edgeMarginMm);
      const [ax1, ay1] = toWorld(g, k0, area.x1 - o.edgeMarginMm, area.y1 - o.edgeMarginMm);
      const inside = contains({ x0: ax0, y0: ay0, x1: ax1, y1: ay1 }, r);
      const clear = !placed.some((q) => overlaps({ x0: q.x0 - s, y0: q.y0 - s, x1: q.x1 + s, y1: q.y1 + s }, r, 1e-6));
      if (inside && clear) {
        placed.push(r);
        continue;
      }
    }
    let best: { x: number; y: number; d: number; k: number } | null = null;
    for (let k = 0; k < o.plateCount; k++) {
      const c = nearestFreeSpot(g, k, r, p.extruders, placed, o);
      if (c && (!best || c.d < best.d)) best = { ...c, k };
    }
    if (!best) {
      noRoom.push(p.id);
      placed.push(r);
      continue;
    }
    placed.push({ x0: best.x, y0: best.y, x1: best.x + w(r), y1: best.y + h(r) });
    moves.push({ id: p.id, dx: best.x - r.x0, dy: best.y - r.y0, plate: best.k });
  }
  return { moves, noRoom };
}
