/** DuoLock solids: the loose parts against CadQuery, grooves in a stamp, ears and holes on a cutter (R23.5 §3). */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { deserializeShape, getOC, measureVolume, type Shape3D } from 'replicad';
import { cookieShape, debossStamp, defaultContourOptions, duoLockSpec, lockEar, lockFits, lockPoint, offset, placeLocks, pointInRing, silhouetteCutter, traceRaster, type LockSite, type P3, type PolyFace, type Region, type Vec2 } from '@charm-studio/contours';
import { defaultCutterSettings } from '@charm-studio/document';
import { addLockEars, cutLockGrooves, lockPart, minLockBackingMm } from '../src/occt/duolock';
import { duolockParts, LOCK_PARTS } from '../src/occt/duolockParts';
import { buildPolySolid } from '../src/occt/faceted';
import { polyMesh, polyVolume } from '../src/occt/meshFaces';
import { withSeat } from '../src/occt/seat';
import { setupOCCT } from './helpers';
import { decodePng } from '../../contours/test/png';
import audit from '../../../docs/research/duolock/audit.json';

beforeAll(setupOCCT);

const { ear, groove } = duoLockSpec;
const PIVOT = duoLockSpec.pivotX - duoLockSpec.stampEdgeX, PARK = duoLockSpec.dimpleRadius;
const handle = { center: [0, 0] as Vec2, diameterMm: 15 };

const sound = (s: Shape3D) => {
  const oc = getOC();
  const c = new oc.BRepCheck_Analyzer(s.wrapped as never, true, false, false);
  const e = new oc.TopExp_Explorer(s.wrapped as never, oc.TopAbs_ShapeEnum.TopAbs_SOLID as never, oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never);
  let bodies = 0;
  for (; e.More(); e.Next()) bodies++;
  expect({ valid: c.IsValid(), bodies }).toEqual({ valid: true, bodies: 1 });
  c.delete();
  e.delete();
};
/** One closed shell: every edge is used once each way, all faces hang together, each face is flat; and OCCT agrees. */
function closed(faces: PolyFace[]) {
  const key = (p: P3) => p.join(), used = new Map<string, number>();
  const group = faces.map((_, i) => i), find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i]!)));
  faces.forEach((f, i) => {
    let n = [0, 0, 0];
    for (const r of [f.outer, ...f.holes]) r.forEach((a, k) => {
      const b = r[(k + 1) % r.length]!, id = `${key(a)}|${key(b)}`;
      expect(used.has(id)).toBe(false);
      used.set(id, i);
      n = [n[0]! + (a[1] - b[1]) * (a[2] + b[2]), n[1]! + (a[2] - b[2]) * (a[0] + b[0]), n[2]! + (a[0] - b[0]) * (a[1] + b[1])];
    });
    const l = Math.hypot(...n), o = f.outer[0]!;
    expect(l).toBeGreaterThan(0);
    for (const p of f.outer) if (Math.abs((p[0] - o[0]) * n[0]! + (p[1] - o[1]) * n[1]! + (p[2] - o[2]) * n[2]!) / l > 1e-6) throw new Error(`Face ${i} is not flat`);
  });
  let open = 0;
  for (const [id, i] of used) {
    const j = used.get(id.split('|').reverse().join('|'));
    if (j === undefined) open++;
    else group[find(i)] = find(j);
  }
  expect({ open, shells: new Set(faces.map((_, i) => find(i))).size }).toEqual({ open: 0, shells: 1 });
  const solid = buildPolySolid(faces);
  sound(solid);
  expect(Math.abs(measureVolume(solid) / polyVolume(faces) - 1)).toBeLessThan(1e-9);
  solid.delete();
}
/** Heights where the vertical line through p passes the surface, from the planar faces: pairs of in and out. */
const boxes = new WeakMap<PolyFace, [number, number, number, number]>();
function column(faces: PolyFace[], [x, y]: Vec2): number[] {
  const z: number[] = [];
  for (const f of faces) {
    let b = boxes.get(f);
    if (!b) boxes.set(f, (b = f.outer.reduce<[number, number, number, number]>((a, p) => [Math.min(a[0], p[0]), Math.max(a[1], p[0]), Math.min(a[2], p[1]), Math.max(a[3], p[1])], [Infinity, -Infinity, Infinity, -Infinity])));
    if (x < b[0] || x > b[1] || y < b[2] || y > b[3]) continue;
    const rings = [f.outer, ...f.holes].map((r) => r.map((p) => [p[0], p[1]] as Vec2));
    if (!rings.reduce((a, r) => a !== pointInRing([x, y], r), false)) continue;
    let nx = 0, ny = 0, nz = 0;
    f.outer.forEach((a, i) => {
      const b = f.outer[(i + 1) % f.outer.length]!;
      nx += (a[1] - b[1]) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
    });
    if (Math.abs(nz) > 1e-9) z.push(f.outer[0]![2] - (nx * (x - f.outer[0]![0]) + ny * (y - f.outer[0]![1])) / nz);
  }
  return z.map((v) => Math.round(v * 1e9) / 1e9 + 0).sort((a, b) => a - b);
}
const around = (s: LockSite, y: number, r: number, n = 72) => Array.from({ length: n }, (_, i) => lockPoint(s, [PIVOT + r * Math.cos((i + 0.37) * 2 * Math.PI / n), y + r * Math.sin((i + 0.37) * 2 * Math.PI / n)]));
const params = { mode: 'deboss' as const, backingMm: 4, detailMm: 3, draftDeg: 5, filletMm: 0, backingClearanceMm: 1.5, mirror: true, minFaceWallMm: 0.5, minRemainingMm: 1.5, recess: null };
const box = (w: number, h: number): Region => ({ outer: [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], holes: [] });
const block = (g: Region, z: number): PolyFace[] => {
  const at = (h: number) => g.outer.map(([x, y]) => [x, y, h] as P3);
  return [{ outer: at(0).reverse(), holes: [] }, { outer: at(z), holes: [] }, ...g.outer.map((a, i) => {
    const b = g.outer[(i + 1) % g.outer.length]!;
    return { outer: [[...a, 0], [...b, 0], [...b, z], [...a, z]] as P3[], holes: [] };
  })];
};
const art = (file: string) => {
  const a = traceRaster(decodePng(readFileSync(new URL(`../../../fixtures/artwork/${file}`, import.meta.url))), { ...defaultContourOptions(), size: { mode: 'fit', longestMm: 66.5 } });
  return debossStamp(a.detail, a.silhouette, params);
};
const designs = new Map<string, ReturnType<typeof debossStamp>>();
const design = (name: string) => {
  let d = designs.get(name);
  if (!d) {
    const shape = (id: Parameters<typeof cookieShape>[0], w: number, h: number) => debossStamp([box(10, 6)], cookieShape(id, w - 3, h - 3), params);
    designs.set(name, (d = name === 'goat' ? art('goat.png') : name === 'jumpsuit' ? art('jumpsuit-decoded.png') : name === 'heart' ? shape('heart', 70, 65) : shape('circle', 70, 70)));
  }
  return d;
};
const DESIGNS = ['circle', 'heart', 'goat', 'jumpsuit'];

describe('loose parts', () => {
  it('are the R23.5 set: two levers, two receivers, four pin halves, two clips', () => {
    expect(duolockParts.revision).toBe(duoLockSpec.revision);
    expect(duoLockSpec.perSet).toEqual({ lever: 2, receiver: 2, pinHalf: 4, clip: 2 });
    expect(audit.sweep).toMatchObject({ step_deg: 0.25, poses: 361, unintended_count: 0 });
  });

  it.each(LOCK_PARTS)('%s: one valid solid on the bed with the CadQuery volume and size', (part) => {
    const s = lockPart(part), a = audit.parts[part];
    sound(s);
    expect(Math.abs(measureVolume(s) - a.volume_mm3)).toBeLessThan(1e-3);
    const b = s.boundingBox;
    const [[x0, y0, z0], [x1, y1, z1]] = b.bounds;
    expect(Math.abs(z0)).toBeLessThan(1e-3);
    [x1 - x0, y1 - y0, z1 - z0].forEach((v, i) => expect(Math.abs(v - a.size_mm[i]!)).toBeLessThan(0.01));
    b.delete();
    s.delete();
  });
});

describe('grooves in the stamp', () => {
  it('match the CadQuery groove on a straight edge, whichever way the edge faces', () => {
    for (const deg of [0, 37]) {
      const t = (deg * Math.PI) / 180;
      const g: Region = { outer: box(60, 50).outer.map(([x, y]) => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)]), holes: [] };
      const { sites } = placeLocks([g], { handle });
      expect(sites!.every((s) => s.insetMm === 0)).toBe(true);
      const faces = cutLockGrooves(block(g, 4), sites!, { backingMm: 4 });
      closed(faces);
      expect(60 * 50 * 4 - polyVolume(faces)).toBeCloseTo(2 * audit.parts.grooveTool.removed_from_straight_edge_mm3, 3);
      // The same solid as cutting the CadQuery tool out with OCCT.
      let solid = buildPolySolid(block(g, 4));
      for (const s of sites!) {
        const tool = (deserializeShape(duolockParts.tool) as Shape3D).rotate(s.angleDeg).translate([s.x, s.y, 0]);
        const next = solid.cut(tool) as Shape3D;
        solid.delete();
        tool.delete();
        solid = next;
      }
      const mine = buildPolySolid(faces);
      for (const [a, b] of [[solid, mine], [mine, solid]] as const) {
        const rest = a.cut(b) as Shape3D;
        expect(Math.abs(measureVolume(rest))).toBeLessThan(1e-3);
        rest.delete();
      }
      mine.delete();
      solid.delete();
      for (const s of sites!) expect(column(faces, lockPoint(s, [4, 0]))).toEqual([2.05, 4]); // 1.95 mm left
    }
  });

  it.each(DESIGNS)('%s: one closed body, mouths open, the rest of the stamp untouched', (name) => {
    const d = design(name);
    const { sites } = placeLocks(d.backing, { handle });
    expect(sites).not.toBeNull();
    const before = d.solids[0]!.faces, faces = cutLockGrooves(before, sites!, { backingMm: 4 });
    closed(faces);
    const removed = polyVolume(before) - polyVolume(faces);
    expect(Math.abs(removed / 2 - audit.parts.grooveTool.removed_from_straight_edge_mm3)).toBeLessThan(4); // a curved edge gains or loses a little at the mouth
    for (const s of sites!) {
      for (const x of [0.4, 2, 5, 7.6]) {
        expect(column(faces, lockPoint(s, [x, 0]))[0]).toBeCloseTo(groove.depth, 6);
        expect(column(faces, lockPoint(s, [x, 1.3]))[0]).toBeCloseTo(groove.depth, 6);
        // Under the head only the shoulder is left: 0 to about 1.1, then open to 2.05.
        for (const y of [1.6, -1.6]) expect(column(faces, lockPoint(s, [x, y])).slice(0, 3).map((z) => +z.toFixed(2))).toEqual([0, 1.06, 2.05]);
        expect(column(faces, lockPoint(s, [x, 2]))[0]).toBe(0);
      }
      expect(column(faces, lockPoint(s, [7.7, 0]))[0]).toBe(0);
    }
    const kept = new Set(faces);
    expect(before.filter((f) => !kept.has(f)).every((f) => f.outer.some((p) => p[2] === 0))).toBe(true);
    expect(polyMesh(faces).indices.length).toBeGreaterThan(0);
  });

  it('leaves room for the handle seat, which is still built into the same shell', () => {
    const d = design('heart');
    const { sites } = placeLocks(d.backing, { handle });
    const faces = cutLockGrooves(d.solids[0]!.faces, sites!, { backingMm: 4 });
    withSeat('V7.1', 15, 0, 0, (seat) => {
      const s = buildPolySolid(faces, seat);
      sound(s);
      expect(measureVolume(s)).toBeCloseTo(polyVolume(faces) - seat.removed, 2);
      s.delete();
    });
  });

  it('needs 1.50 mm left under the groove', () => {
    expect(minLockBackingMm()).toBeCloseTo(3.55, 9);
    expect(minLockBackingMm(3)).toBeCloseTo(6.55, 9);
    const faces = block(box(60, 50), 3.5);
    expect(() => cutLockGrooves(faces, [], { backingMm: 3.5 })).toThrow(/at least 3\.55 mm/);
    expect(() => cutLockGrooves(faces, [], { backingMm: 6.5, engravingMm: 3 })).toThrow(/at least 6\.55 mm/);
    expect(cutLockGrooves(faces, [], { backingMm: 3.55 })).toEqual(faces);
  });
});

describe('ears on the cutter', () => {
  const check = (outline: Region[], sites: readonly LockSite[]) => {
    const r = silhouetteCutter(outline, defaultCutterSettings());
    const before = r.solids[0]!.faces;
    const t0 = performance.now();
    const faces = addLockEars(before, sites, r.inner);
    if (process.env.TIMING) process.stdout.write(`${before.length} faces, ears in ${Math.round(performance.now() - t0)} ms\n`);
    closed(faces);
    // The bore, the cutter's wall and the blade are the very same faces.
    const kept = new Set(faces), lipTop = defaultCutterSettings().lipHeightMm;
    const changed = before.filter((f) => !kept.has(f));
    expect(changed.every((f) => f.outer.every((p) => p[2] <= lipTop))).toBe(true);
    const bed = (fs: PolyFace[]) => fs.filter((f) => f.outer.every((p) => p[2] === 0));
    expect(bed(faces)).toHaveLength(1);
    expect(bed(faces)[0]!.holes[0]).toEqual(bed(before)[0]!.holes[0]);
    expect(faces.every((f) => f.outer.every((p) => p[2] >= 0))).toBe(true);
    for (const s of sites) {
      for (const [y, d] of [[0, ear.pivotHole], [-PARK, ear.parkingHole]] as const) {
        for (const q of [lockPoint(s, [PIVOT, y]), ...around(s, y, d / 2 - 1e-4)]) expect(column(faces, q)).toEqual([]); // open right through
        for (const q of around(s, y, d / 2 + 0.005)) expect(column(faces, q)).toEqual([0, ear.thickness]); // and no larger
      }
      // A flat 3.00 mm bearing under the whole clip, and a whole rim around the parking hole.
      for (const rad of [2.8, 3.5, 3.69]) for (const q of around(s, 0, rad)) expect(column(faces, q)).toEqual([0, ear.thickness]);
      for (const q of around(s, -PARK, ear.pad / 2 - 0.01)) {
        const [low, high] = column(faces, q);
        expect(low).toBe(0);
        expect(high).toBeGreaterThanOrEqual(ear.thickness);
      }
    }
    // Away from the ears the lip is as it was.
    const ears = offset(sites.flatMap((s) => lockEar(s, r.inner)), 0.01);
    for (const ring of offset(r.inner, 4).map((g) => g.outer)) ring.filter((_, i) => i % 7 === 0).forEach((q) => {
      if (ears.some((g) => pointInRing(q, g.outer))) return;
      const a = column(before, q), b = column(faces, q);
      expect(b).toHaveLength(a.length);
      a.forEach((z, i) => expect(b[i]).toBeCloseTo(z, 6));
    });
    return polyVolume(faces) - polyVolume(before);
  };

  it('match the CadQuery ear on a straight edge', () => {
    // The cutter's clearance is 0.355 here, so the sites stand 0.005 further out for the same fit as the audit.
    const sites = [{ x: -35.005, y: 0, angleDeg: 0, insetMm: 0 }, { x: 35.005, y: 0, angleDeg: 180, insetMm: 0 }];
    const added = check(cookieShape('square', 70, 70), sites);
    if (process.env.TIMING) process.stdout.write(`added ${added}\n`);
    expect(Math.abs(added - 2 * audit.cutter.volume_added_by_ear_and_holes_mm3)).toBeLessThan(0.15);
  });

  it.each(DESIGNS)('%s: one closed body, open holes, 3 mm ears; bore, wall and blade unchanged', (name) => {
    const d = design(name);
    const { sites } = placeLocks(d.backing, { handle });
    expect(sites!.every((s) => lockFits(d.backing, s, { handle }))).toBe(true);
    expect(check(d.backing, sites!)).toBeGreaterThan(100);
  });

  it('works for other cutter lips', () => {
    const b = cookieShape('oval', 50, 70), settings = { ...defaultCutterSettings(), lipExtensionMm: 5, lipFlangeMm: 2 };
    const { sites } = placeLocks(b, { handle, lipExtensionMm: 5, lipFlangeMm: 2 });
    const r = silhouetteCutter(b, settings);
    closed(addLockEars(r.solids[0]!.faces, sites!, r.inner));
  });

  it('refuses a place where the pivot would be inside the cookie', () => {
    const r = silhouetteCutter(cookieShape('square', 70, 70), defaultCutterSettings());
    expect(() => addLockEars(r.solids[0]!.faces, [{ x: 0, y: 0, angleDeg: 0, insetMm: 0 }], r.inner)).toThrow(/does not fit/);
    expect(addLockEars(r.solids[0]!.faces, [], r.inner)).toEqual(r.solids[0]!.faces);
  });
});
