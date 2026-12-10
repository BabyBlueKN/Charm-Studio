import { describe, expect, it } from 'vitest';
import { bambuCatalog as cat } from '../src/bambu';
import { printerById } from '../src/catalog';
import { arrange, checkPlacement, makeRoom, placeParts, plateGeometry, plateIndexOf, plateRect, toPrinter, toWorld, usableArea, type PartFootprint, type Rect } from '../src/plates';

const fallback = { width: 256, depth: 256, height: 256 };
const a1 = plateGeometry(printerById(cat, 'N2S')!, fallback, 0.2);
const x2d = plateGeometry(printerById(cat, 'N6')!, fallback, 0.2);
const x1c = plateGeometry(printerById(cat, 'BL-P001')!, fallback, 0.2);

const part = (id: string, w: number, d: number, h = 10, at: [number, number] = [0, 0], extruders = [0]): PartFootprint => ({
  id,
  min: [at[0] - w / 2, at[1] - d / 2, 0],
  max: [at[0] + w / 2, at[1] + d / 2, h],
  extruders,
});

/** Apply moves and return each part's printer-space rectangle and plate. */
function placed(g: ReturnType<typeof plateGeometry>, parts: PartFootprint[], moves: ReturnType<typeof arrange>['moves']) {
  return moves.map((m) => {
    const p = parts.find((q) => q.id === m.id)!;
    const x0 = p.min[0] + m.dx;
    const y0 = p.min[1] + m.dy;
    const [px, py] = toPrinter(g, m.plate, x0, y0);
    const r: Rect = { x0: px, y0: py, x1: px + p.max[0] - p.min[0], y1: py + p.max[1] - p.min[1] };
    return { id: m.id, plate: m.plate, r, world: { x0, y0, x1: x0 + p.max[0] - p.min[0], y1: y0 + p.max[1] - p.min[1] } };
  });
}

function gapBetween(a: Rect, b: Rect): number {
  const dx = Math.max(0, Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1));
  const dy = Math.max(0, Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1));
  return Math.hypot(dx, dy) === 0 ? -1 : Math.max(dx, dy);
}

const opts = { spacingMm: 5, edgeMarginMm: 2, maxPlates: 50, plateCount: 1 };

describe('plate geometry', () => {
  it('lays plates out in a row and converts to printer coordinates', () => {
    expect(plateRect(a1, 0)).toEqual({ x0: -128, y0: -128, x1: 128, y1: 128 });
    expect(a1.pitchMm).toBeCloseTo(307.2, 9);
    expect(toPrinter(a1, 0, -128, -128)).toEqual([0, 0]);
    expect(toPrinter(a1, 1, 307.2, 0)).toEqual([128, 128]);
    expect(toWorld(a1, 2, 0, 0)).toEqual(toWorld(a1, 2, 0, 0));
    const [wx, wy] = toWorld(a1, 2, 10, 20);
    expect(toPrinter(a1, 2, wx, wy)).toEqual([10, 20]);
    expect(plateIndexOf(a1, { x0: 290, y0: -5, x1: 320, y1: 5 }, 2)).toBe(1);
    expect(plateIndexOf(a1, { x0: 290, y0: -5, x1: 320, y1: 5 }, 1)).toBe(-1);
    expect(plateIndexOf(a1, { x0: 150, y0: -5, x1: 160, y1: 5 }, 2)).toBe(-1); // in the gap
  });

  it('uses the area both X2D nozzles reach when both may print', () => {
    expect(usableArea(x2d, [0]).area).toEqual({ x0: 0, y0: 0, x1: 256, y1: 256 });
    expect(usableArea(x2d, [0, 1]).area).toEqual({ x0: 20.5, y0: 0, x1: 256, y1: 256 });
    expect(usableArea(x2d, [0, 1]).heightMm).toBe(256);
    expect(usableArea(x2d, [0]).heightMm).toBe(261);
  });
});

describe('placement checks', () => {
  const names = (id: string) => id;
  it('finds parts off the plates, outside the area, too tall, in excluded zones and below the plate', () => {
    const parts = [
      part('ok', 20, 20, 10),
      part('off', 20, 20, 10, [600, 0]),
      part('edge', 20, 20, 10, [125, 0]),
      part('tall', 20, 20, 300, [0, 50]),
      { ...part('sunk', 20, 20, 10, [50, 50]), min: [40, 40, -1] as [number, number, number] },
    ];
    const issues = checkPlacement(a1, 1, parts, () => [0], names);
    expect(issues.map((i) => `${i.id}:${i.code}`)).toEqual(['off:off-plate', 'edge:outside-area', 'tall:too-tall', 'sunk:below-plate']);
    const corner = part('corner', 10, 10, 5, [-128 + 10, -128 + 10]);
    expect(checkPlacement(x1c, 1, [corner], () => [0], names).map((i) => i.code)).toEqual(['excluded-zone']);
    const left = part('left', 10, 10, 5, [-128 + 10, 0]);
    expect(checkPlacement(x2d, 1, [left], () => [0], names)).toEqual([]);
    expect(checkPlacement(x2d, 1, [left], () => [0, 1], names).map((i) => i.code)).toEqual(['outside-area']);
  });
});

describe('automatic arrangement', () => {
  it('puts nine 60 mm parts on one A1 plate and the tenth on a new plate, with spacing and margins kept', () => {
    const parts = Array.from({ length: 10 }, (_, i) => part(`p${i}`, 60, 60));
    const r = arrange(a1, parts, [], opts);
    expect(r.tooLarge).toEqual([]);
    expect(r.plateCount).toBe(2);
    const out = placed(a1, parts, r.moves);
    expect(out.filter((o) => o.plate === 0)).toHaveLength(9);
    for (const o of out) {
      expect(o.r.x0).toBeGreaterThanOrEqual(2 - 1e-9);
      expect(o.r.y0).toBeGreaterThanOrEqual(2 - 1e-9);
      expect(o.r.x1).toBeLessThanOrEqual(254 + 1e-9);
      expect(o.r.y1).toBeLessThanOrEqual(254 + 1e-9);
      expect(plateIndexOf(a1, o.world, r.plateCount)).toBe(o.plate);
    }
    for (const a of out) for (const b of out) if (a !== b && a.plate === b.plate) expect(gapBetween(a.r, b.r)).toBeGreaterThanOrEqual(5 - 1e-9);
  });

  it('centres a single cookie set on the plate', () => {
    const parts = [part('stamp', 70, 30, 7, [300, 300]), part('cutter', 86, 46, 20, [-400, 0])];
    const out = placed(a1, parts, arrange(a1, parts, [], opts).moves);
    const x0 = Math.min(...out.map((o) => o.r.x0));
    const x1 = Math.max(...out.map((o) => o.r.x1));
    const y0 = Math.min(...out.map((o) => o.r.y0));
    const y1 = Math.max(...out.map((o) => o.r.y1));
    expect((x0 + x1) / 2).toBeCloseTo(128, 6);
    expect((y0 + y1) / 2).toBeCloseTo(128, 6);
    expect(gapBetween(out[0]!.r, out[1]!.r)).toBeGreaterThanOrEqual(5 - 1e-9);
  });

  it('keeps clear of locked parts and excluded zones, and reports parts too large for any plate', () => {
    const lockedPart = part('locked', 100, 100, 10, [0, 0]);
    const parts = [part('a', 120, 120), part('b', 60, 60), part('huge', 300, 40)];
    const r = arrange(x1c, parts, [lockedPart], opts);
    expect(r.tooLarge).toEqual(['huge']);
    expect(r.noRoom).toEqual([]);
    const full = arrange(a1, Array.from({ length: 5 }, (_, i) => part(`f${i}`, 200, 200)), [], { ...opts, maxPlates: 3 });
    expect(full.tooLarge).toEqual([]);
    expect(full.noRoom).toHaveLength(2);
    expect(full.plateCount).toBe(3);
    const out = placed(x1c, parts, r.moves);
    const [lx, ly] = toPrinter(x1c, 0, -50, -50);
    const lockedRect = { x0: lx, y0: ly, x1: lx + 100, y1: ly + 100 };
    for (const o of out) {
      if (o.plate === 0) expect(gapBetween(o.r, lockedRect)).toBeGreaterThanOrEqual(5 - 1e-9);
      for (const e of x1c.excluded) expect(gapBetween(o.r, e)).toBeGreaterThanOrEqual(2.5 - 1e-9);
    }
  });

  it('stays inside the area both X2D nozzles reach for two-filament prints', () => {
    const parts = Array.from({ length: 12 }, (_, i) => part(`p${i}`, 50, 40, 10, [0, 0], [0, 1]));
    const out = placed(x2d, parts, arrange(x2d, parts, [], opts).moves);
    for (const o of out) expect(o.r.x0).toBeGreaterThanOrEqual(20.5 + 2 - 1e-9);
  });

  it('never overlaps on random inputs (seeded) and handles 200 parts quickly', () => {
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const parts = Array.from({ length: 200 }, (_, i) => part(`r${i}`, 5 + rnd() * 80, 5 + rnd() * 80, 5));
    const t = performance.now();
    const r = arrange(a1, parts, [], opts);
    const ms = performance.now() - t;
    expect(r.tooLarge).toEqual([]);
    const out = placed(a1, parts, r.moves);
    expect(out).toHaveLength(200);
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) if (out[i]!.plate === out[j]!.plate) expect(gapBetween(out[i]!.r, out[j]!.r)).toBeGreaterThanOrEqual(5 - 1e-6);
    for (const o of out) expect(o.r.x0 >= 2 - 1e-6 && o.r.y0 >= 2 - 1e-6 && o.r.x1 <= 254 + 1e-6 && o.r.y1 <= 254 + 1e-6).toBe(true);
    expect(ms).toBeLessThan(2000);
  });
});

describe('make room after a part grows in place', () => {
  const ro = { spacingMm: 5, edgeMarginMm: 2, plateCount: 2 };
  const moved = (parts: PartFootprint[], m: ReturnType<typeof makeRoom>['moves']) =>
    parts.map((p) => {
      const mv = m.find((q) => q.id === p.id);
      return { x0: p.min[0] + (mv?.dx ?? 0), y0: p.min[1] + (mv?.dy ?? 0), x1: p.max[0] + (mv?.dx ?? 0), y1: p.max[1] + (mv?.dy ?? 0) };
    });

  it('moves only the overlapped neighbour, the shortest way, keeping the spacing; the grown part stays', () => {
    // Stamp grew to 70 mm wide at the origin; the cutter (60 mm) sits 40 mm to the right, now overlapping.
    const parts = [part('stamp', 70, 50), part('cutter', 60, 55, 15, [40, 0]), part('handle', 15, 15, 17, [-80, 60])];
    const r = makeRoom(a1, parts, new Set(['stamp']), new Set(), ro);
    expect(r.noRoom).toEqual([]);
    expect(r.moves.map((m) => m.id)).toEqual(['cutter']);
    const [s, c, hd] = moved(parts, r.moves);
    expect(gapBetween(s!, c!)).toBeGreaterThanOrEqual(5 - 1e-9);
    expect(gapBetween(c!, hd!)).toBeGreaterThanOrEqual(5 - 1e-9);
    // Shortest move: straight right, to exactly 5 mm from the stamp.
    expect(r.moves[0]!.dy).toBeCloseTo(0, 9);
    expect(c!.x0).toBeCloseTo(35 + 5, 9);
  });

  it('never moves locked parts or parts that do not overlap the grown one', () => {
    const parts = [part('stamp', 70, 50), part('cutter', 60, 55, 15, [40, 0]), part('near', 10, 10, 5, [0, 30])];
    const locked = makeRoom(a1, parts, new Set(['stamp']), new Set(['cutter']), ro);
    expect(locked.moves).toEqual([]);
    // 'near' is 0 mm from the stamp (touching edges, no overlap): left alone.
    const r = makeRoom(a1, parts, new Set(['stamp']), new Set(), ro);
    expect(r.moves.map((m) => m.id)).toEqual(['cutter']);
  });

  it('stays inside the printable area: a neighbour pushed toward the edge goes another way', () => {
    // Stamp at the right edge of the A1 plate (x up to 126); the cutter overlaps it and cannot move further right.
    const parts = [part('stamp', 60, 60, 7, [96, 0]), part('cutter', 40, 40, 15, [110, 10])];
    const r = makeRoom(a1, parts, new Set(['stamp']), new Set(), ro);
    expect(r.moves).toHaveLength(1);
    const c = moved(parts, r.moves)[1]!;
    expect(c.x1).toBeLessThanOrEqual(128 - 2 + 1e-9);
    expect(gapBetween(moved(parts, r.moves)[0]!, c)).toBeGreaterThanOrEqual(5 - 1e-9);
  });

  it('reports parts with no free spot on their plate and leaves them in place', () => {
    const parts = [part('stamp', 240, 240), part('cutter', 60, 60, 15, [10, 10])];
    const r = makeRoom(a1, parts, new Set(['stamp']), new Set(), ro);
    expect(r.moves).toEqual([]);
    expect(r.noRoom).toEqual(['cutter']);
  });
});

describe('placing newly added parts (1.1.1: new cookie sets landed off the plate)', () => {
  const ro = { spacingMm: 5, edgeMarginMm: 2, plateCount: 1 };
  const after = (parts: PartFootprint[], m: ReturnType<typeof placeParts>['moves']) =>
    parts.map((p) => {
      const mv = m.find((q) => q.id === p.id);
      return { x0: p.min[0] + (mv?.dx ?? 0), y0: p.min[1] + (mv?.dy ?? 0), x1: p.max[0] + (mv?.dx ?? 0), y1: p.max[1] + (mv?.dy ?? 0) };
    });

  it('a set added beside the plate moves onto it, clear of the parts already there, which stay put', () => {
    const plate = plateRect(a1, 0);
    const parts = [part('old-stamp', 70, 70), part('old-cutter', 80, 80, 20, [-80, 0]), part('new-stamp', 70, 50, 7, [plate.x1 + 60, 0]), part('new-cutter', 80, 60, 20, [plate.x1 + 160, 0]), part('new-handle', 15, 15, 17, [plate.x1 + 240, 0])];
    const r = placeParts(a1, parts, new Set(['new-stamp', 'new-cutter', 'new-handle']), new Set(), ro);
    expect(r.noRoom).toEqual([]);
    expect(r.moves.map((m) => m.id).sort()).toEqual(['new-cutter', 'new-handle', 'new-stamp']);
    const rects = after(parts, r.moves);
    const usable = usableArea(a1, [0]).area;
    const [ux0, uy0] = toWorld(a1, 0, usable.x0 + 2, usable.y0 + 2);
    const [ux1, uy1] = toWorld(a1, 0, usable.x1 - 2, usable.y1 - 2);
    for (const q of rects) {
      expect(q.x0).toBeGreaterThanOrEqual(ux0 - 1e-9);
      expect(q.y0).toBeGreaterThanOrEqual(uy0 - 1e-9);
      expect(q.x1).toBeLessThanOrEqual(ux1 + 1e-9);
      expect(q.y1).toBeLessThanOrEqual(uy1 + 1e-9);
    }
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(gapBetween(rects[i]!, rects[j]!)).toBeGreaterThanOrEqual(5 - 1e-9);
  });

  it('a new part already on a free spot of the plate is left where it is', () => {
    const parts = [part('old', 50, 50), part('new', 30, 30, 5, [60, 60])];
    expect(placeParts(a1, parts, new Set(['new']), new Set(), ro).moves).toEqual([]);
  });

  it('reports parts that fit nowhere, and leaves locked parts alone', () => {
    const parts = [part('big', 240, 240), part('new', 60, 60, 5, [400, 0])];
    const r = placeParts(a1, parts, new Set(['new']), new Set(), ro);
    expect(r.noRoom).toEqual(['new']);
    expect(placeParts(a1, [part('new', 60, 60, 5, [400, 0])], new Set(['new']), new Set(['new']), ro).moves).toEqual([]);
  });
});
