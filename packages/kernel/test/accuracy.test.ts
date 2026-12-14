import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { getOC, type Shape3D } from 'replicad';
import { contourDefaults, studioDefaults, modelingDefaults } from '@charm-studio/defaults';
import { commands, createProject, defaultStampSettings, defaultTextSpec, DocumentStore } from '@charm-studio/document';
import { cookieShape, cookieShapeBox, defaultContourOptions, difference, draftProfile, importSvgArtwork, offset, thicken, traceRaster } from '@charm-studio/contours';
import { loadFont, textArtwork } from '@charm-studio/typography';
import { decodePng } from '../../contours/test/png';
import { evaluateExpression, fmt } from '../../../apps/web/src/ui/expr';
import { auditStl } from './accuracyMesh';
import { Evaluator } from '../src/occt/evaluator';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);
const fixtures = ['svg', 'png', 'heart', 'star', 'text', 'custom'] as const;
type Fixture = typeof fixtures[number];
const png = decodePng(readFileSync('fixtures/artwork/teddy-bear.png'));
const svg = readFileSync('fixtures/artwork/teddy-bear.svg', 'utf8');
const font = loadFont(new Uint8Array(readFileSync('apps/web/public/fonts/but-lua/ButLua-Regular.ttf')));

function design(name: Fixture) {
  if (name === 'svg' || name === 'png') {
    const options = defaultContourOptions();
    const a = name === 'svg' ? importSvgArtwork(svg, options) : traceRaster(png, options);
    const { minFeatureWidthMm, minGapMm, thickenStepMm } = contourDefaults;
    const detail = thicken(a.detail, {
      minFeatureWidthMm, minGapMm, stepMm: thickenStepMm,
      longestMm: Math.max(a.widthMm, a.heightMm)
    }).regions;
    return { artwork: { detail, silhouette: a.silhouette, source: null } };
  }
  if (name === 'text') {
    const text = defaultTextSpec('Charm');
    const { regions } = textArtwork(font, text);
    return { artwork: { detail: regions, silhouette: regions, source: null, text }, backing: { shape: 'pill' as const } };
  }
  // CookieStudio's inset border and flare compensation, before inspector edits.
  const shape = name === 'custom' ? 'heart' : name;
  const outline = cookieShape(shape, ...cookieShapeBox(shape, studioDefaults.stampFootprintMm));
  const outer = offset(outline, -studioDefaults.borderInsetMm, 0.01);
  const detail = difference(outer, offset(outer, -studioDefaults.borderWidthMm, 0.01));
  const s = defaultStampSettings('deboss');
  const flare = draftProfile(s.detailMm, s.draftDeg, s.filletMm, 0.02).at(-1)!.s;
  return {
    artwork: { detail, silhouette: offset(outline, -flare, 0.01), source: null },
    backing: { shape: 'auto' as const }, stampSettings: { backingClearanceMm: 0 }
  };
}

it('retains hundredths through numeric input and display', () => {
  for (const v of [17.01, 0.51, 4.01, 3.01]) expect(evaluateExpression(fmt(v))).toBe(v);
});

// Footprint sizing (R23.5 §1) is asserted on the creation path in sizing.test.ts (CX-06): finished
// stamp 65.00 ± 0.05 mm for the teddy SVG/PNG and shapes, requested bores 80.00 ± 0.05 mm. The sets
// below are built directly, so their footprint is recorded, not asserted.

it.each(fixtures.filter(name => name === 'star' || process.env.ACCURACY === '1'))('%s matched set', async name => {
  const times: Record<string, number> = {};
  function timed<T>(key: string, fn: () => T) {
    const t = performance.now();
    const result = fn();
    times[key] = performance.now() - t;
    return result;
  }
  const store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store, { name, ...timed('trace', () => design(name)) });
  if (name === 'custom') {
    commands.setCutterSettings(store, ids.cutterId!, { heightMm: 18.01, cuttingEdgeMm: 0.61 });
    commands.setStampSettings(store, ids.stampId, { backingMm: 4.51, detailMm: 2.81 });
  }
  const { nodes } = store.project;
  const stamp = nodes[ids.stampId]!, cutter = nodes[ids.cutterId!]!, handle = nodes[ids.handleId!]!;
  if (stamp.kind !== 'stamp' || cutter.kind !== 'cutter' || handle.kind !== 'handle') throw Error('Missing parts');
  expect(cutter.settings.standard).toBe('R23.5');
  expect([stamp.settings.standard, handle.settings.standard]).toEqual(['V7', 'V7']);

  const ev = new Evaluator();
  try {
    // Use the worker cache directly to force lazy solids without display tessellation.
    async function solid(n: typeof stamp | typeof cutter | typeof handle) {
      const start = performance.now();
      const memo = new Map<string, string | null>();
      const key = ev['geomKey'](nodes, n.id, memo)!;
      const entry = await ev['build'](nodes, n.id, key, memo, { built: 0, hits: 0 });
      if (!entry.shape) throw Error(entry.error);
      times[n.kind] = performance.now() - start;

      return entry.shape;
    }
    const s = await solid(stamp), c = await solid(cutter), h = await solid(handle);
    const start = performance.now();
    const files = [];
    for (const n of [stamp, cutter, handle]) files.push(await ev.exportStl({ nodes, rootIds: [n.id] }));
    times.export = performance.now() - start;
    console.log(name, JSON.stringify(times), modelingDefaults.exportTessellation);
    const audits = files.map((file, i) => auditStl(file.bytes, [s, c, h][i]!));
    console.log(name, JSON.stringify(audits));
    const values = inspect(s, c, h);
    console.log(name, JSON.stringify(values));
    const custom = name === 'custom';
    const targets = {
      height: custom ? 18.01 : 17, backing: custom ? 4.51 : 4, detail: custom ? 2.81 : 3,
      total: custom ? 7.32 : 7, gap: 0.35, edge: custom ? 0.61 : 0.5, wall: 2,
      mouth: 15, depth: 2.5, overall: 17.22, base: 15, stub: 13, insert: 2.12,
      exposed: 15.1, rim: 0.1, grip: 15, hole: 4, lug: 14.6, lugHeight: 0.68,
      ribHeight: 0.32, ribBase: 0.8, floorGap: 0.38, lugGap: 0.2, stubGap: 0.2,
    };
    // Enforce the tighter typical band even for critical features.
    for (const k of Object.keys(targets) as (keyof typeof targets)[]) {
      for (const v of [values[k]].flat()) expect(Math.abs(v - targets[k]), k).toBeLessThanOrEqual(0.05);
    }
    expect(values.stamp).toBeGreaterThan(0);
    if (name === 'heart' || custom) expect(Math.abs(values.stamp - studioDefaults.stampFootprintMm)).toBeLessThanOrEqual(0.05);
    expect(values.bore).toBeGreaterThan(values.stamp);
    for (const audit of audits) {
      expect(audit.error).toBeLessThanOrEqual(0.05);
      expect(audit).toMatchObject({ badEdges: 0, badVertices: 0, reversed: 0, degenerate: 0, positive: true });
    }
  } finally {
    ev.reset();
  }
}, 600000);

type P = [number, number, number];
type Segment = [P, P];
// Stream OCCT edge occurrences. Shared edges repeat, which leaves extrema unchanged
// and avoids the quadratic IsSame scan in Shape.edges on large traced designs.
function segments(part: Shape3D, circles: P[] = []) {
  const oc = getOC(), t = oc.TopAbs_ShapeEnum;
  const ex = new oc.TopExp_Explorer(part.wrapped, t.TopAbs_EDGE, t.TopAbs_SHAPE);
  const lines: Segment[] = [];
  while (ex.More()) {
    const item = ex.Current(), edge = oc.TopoDS.Edge(item);
    const curve = new oc.BRepAdaptor_Curve(edge);
    const a = curve.Value(curve.FirstParameter()), b = curve.Value(curve.LastParameter());
    if (curve.GetType() === oc.GeomAbs_CurveType.GeomAbs_Line) {
      lines.push([[a.X(), a.Y(), a.Z()], [b.X(), b.Y(), b.Z()]]);
    } else if (curve.GetType() === oc.GeomAbs_CurveType.GeomAbs_Circle) {
      const circle = curve.Circle();
      circles.push([circle.Radius() * 2, a.Z(), b.Z()]);
      circle.delete();
    }
    a.delete();
    b.delete();
    curve.delete();
    edge.delete();
    item.delete();
    ex.Next();
  }
  ex.delete();
  return lines;
}
const near = (a: number, b: number) => Math.abs(a - b) < 1e-5;
const level = (lines: Segment[], z: number) => lines.filter(([a, b]) => near(a[2], z) && near(b[2], z));
const longest = (lines: Segment[]) => Math.max(...[0, 1].map(i => {
  const coords = lines.flat().map(p => p[i]!);
  return Math.max(...coords) - Math.min(...coords);
}));

// Closest point on the reference boundary for every vertex and midpoint.
function range(lines: Segment[], reference: Segment[]) {
  const distances = lines.flatMap(([a, b]) => [a, b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const]).map(([x, y]) => {
    let min = Infinity;
    for (const [p, q] of reference) {
      const dx = q[0] - p[0], dy = q[1] - p[1];
      const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy) || 0));
      min = Math.min(min, (x - p[0] - t * dx) ** 2 + (y - p[1] - t * dy) ** 2);
    }
    return Math.sqrt(min);
  });
  return [Math.min(...distances), Math.max(...distances)];
}

function inspect(s: Shape3D, c: Shape3D, h: Shape3D) {
  const circles: P[] = [];
  const stamp = segments(s, circles), cutter = segments(c);
  const footprint = level(stamp, 0).filter(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-6);
  const height = c.boundingBox.bounds[1][2];
  const vertical = cutter.filter(([a, b]) => near(Math.abs(a[2] - b[2]), height));
  const key = (p: P) => p[0].toFixed(5) + ',' + p[1].toFixed(5);
  const inside = new Set(vertical.flat().map(key));
  const top = level(cutter, height);
  const bore = top.filter(([a, b]) => inside.has(key(a)) && inside.has(key(b)));
  const edge = top.filter(([a, b]) => !inside.has(key(a)) && !inside.has(key(b)));
  const wall = level(cutter, 4);
  const backing = Math.max(...stamp.filter(([a, b]) => near(Math.min(a[2], b[2]), 0)).map(([a, b]) => Math.max(a[2], b[2])));
  const total = s.boundingBox.bounds[1][2];
  const mouth = Math.max(...circles.filter(([, z]) => near(z, 0)).map(([d]) => d));
  const depth = Math.max(...circles.map(([, z]) => z));
  const tab = Math.min(...circles.map(([d]) => d));
  const arcs: P[] = [];
  const lines = segments(h, arcs);
  const bottom = arcs.filter(([, z]) => near(z, 0)).map(([d]) => d);
  const stub = Math.min(...bottom), lug = Math.max(...bottom);
  const lugHeight = Math.max(...arcs.filter(([d]) => near(d, lug)).map(([, z]) => z));
  const base = Math.max(...arcs.map(([d]) => d));
  const rimLevels = arcs.filter(([d]) => near(d, base)).map(([, z]) => z);
  const insert = Math.min(...rimLevels), shoulder = Math.max(...rimLevels);
  const overall = h.boundingBox.bounds[1][2];
  const ribTop = Math.max(...lines.flat().map(p => p[2]).filter(z => z < 1.2));
  const ribs = level(lines, lugHeight).filter(([a, b]) => Math.min(Math.abs(a[1]), Math.abs(b[1])) > 6.2);
  const ribBase = Math.max(...ribs.map(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1])));
  // The through-hole intersects both curved grip faces. Measure both opening spans.
  const hole = h.edges.flatMap(e => {
    const [lo, hi] = e.boundingBox.bounds;
    e.delete();
    return lo[2] > 6 && hi[2] < 14 && lo[0] < 0 && hi[0] > 0 ? [hi[0] - lo[0]] : [];
  });
  expect(hole).toHaveLength(2);
  return {
    overall, base, stub, insert, exposed: overall - insert, rim: shoulder - insert,
    grip: overall - shoulder, hole, lug, lugHeight, ribHeight: ribTop - lugHeight, ribBase,
    floorGap: depth - insert, lugGap: (mouth - lug) / 2, stubGap: (tab - stub) / 2,
    height, backing, total, detail: total - backing, stamp: longest(footprint), bore: longest(bore),
    gap: range(bore, footprint), edge: range(edge, bore), wall: range(wall, bore), mouth, depth
  };
}
