/** The cutter's sloping wall was made quicker (2026-12-24); its faces must stay the ones it had before. */
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { cookieShape, silhouetteCutter, type PolyFace, type Region } from '../src/index';
import { defaultCutterSettings } from '@charm-studio/document';

const wavy = (r: number, n: number, waves: number, deep: number): Region[] => [{
  outer: Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n, d = r * (1 + deep * Math.sin(waves * a)); return [d * Math.cos(a), d * Math.sin(a)] as [number, number]; }),
  holes: [],
}];

/** Number of faces and a short name of them all, in their order, to a millionth of a millimetre; made with the code of before. */
const before: [string, Region[], number, string][] = [
  ['star', cookieShape('star', 60, 58), 1008, '3b1d675650ab13bb'],
  ['heart', cookieShape('heart', 60, 58), 4170, '2c5804410451e014'],
  ['round bays', wavy(28, 240, 5, 0.25), 7219, '190d06f9780a2538'],
  ['narrow bays', wavy(26, 420, 9, 0.3), 36008, 'd19a8567670104ae'],
  ['few points', wavy(30, 23, 4, 0.35), 1066, '302358e9685e8cfb'],
];

it.each(before)('a cutter around a %s has the faces it had before', (_, outline, count, name) => {
  const { solids } = silhouetteCutter(outline, defaultCutterSettings()), faces = solids.flatMap((s) => s.faces);
  const text = JSON.stringify(faces, (_k, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e6) + 0 : v));
  expect([faces.length, createHash('sha256').update(text).digest('hex').slice(0, 16)]).toEqual([count, name]);
});

function bay(size: number, width: number, angle: number): Region[] {
  const h = width / 2, a = angle * Math.PI / 180;
  const ring: Region['outer'] = [[-30,-20],[-20,-30],[20,-30],[30,-20],[30,20],[20,30],[10,30],[h,16],[8,2],[6,-8],[-5,-10],[-8,3],[-h,16],[-12,30],[-20,30],[-30,20]];
  return [{ outer: ring.map(([x,y]) => [(x*Math.cos(a)-y*Math.sin(a))*size/60,(y*Math.cos(a)+x*Math.sin(a))*size/60]), holes: [] }];
}

/** Every edge has exactly one mate, traversed in the opposite direction. */
function closed(faces: PolyFace[]) {
  const edges = new Set<string>();
  for (const face of faces) for (const ring of [face.outer, ...face.holes]) {
    let a = ring.at(-1)!.join(',');
    for (const point of ring) {
      const b = point.join(','), key = a + '|' + b;
      if (a === b || edges.has(key)) return false;
      edges.add(key);
      a = b;
    }
  }
  for (const key of edges) {
    const [a, b] = key.split('|');
    if (!edges.has(b + '|' + a)) return false;
  }
  return true;
}

it.each([50, 65, 75, 80])('builds a closed cutter with a narrow bay at %i mm', (size) => {
  const settings = defaultCutterSettings();
  for (const width of [0.6, 1.5, 2, 3, 4, 5, 7, 10, 12]) for (const angle of [0, 17, 63]) {
    const context = [size, width, angle].join(', ');
    const r = silhouetteCutter(bay(size, width, angle), settings);
    expect(r.solids, context).toHaveLength(1);
    expect(closed(r.solids[0]!.faces), context).toBe(true);
    expect(r.clearanceMeasuredMm, context).toBeGreaterThanOrEqual(settings.clearanceMm);
    expect(r.clearanceMeasuredMm, context).toBeLessThan(settings.clearanceMm + 0.01);
    for (const contour of [r.inner, r.edge, r.lip]) expect(contour[0]!.holes, context).toHaveLength(0);
  }
}, 120000);
