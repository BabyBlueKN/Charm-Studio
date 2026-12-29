import { splitterDefaults as D } from '@charm-studio/defaults';
import { beforeAll, expect, it } from 'vitest';
import { loadEngine, type Engine } from '../src/engine';
import { connect, withBands, type TriMesh } from '../src/index';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const SIZES = D.byHand.bands;

/** A head as a ball: the face in front, hair over the rest with a band across it from side to side, and a small spot of the band's color on the neck. */
function head() {
  const q = engine.Manifold.sphere(20, 96).refineToLength(0.8).getMesh(), mesh: TriMesh = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }), { positions: p, indices: x } = mesh;
  const kind = Array.from({ length: x.length / 3 }, (_, t) => {
    const [a, b, c] = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as [number, number, number];
    if (c < -14) return Math.hypot(a, b) < 3 ? 'spot' : 'neck';
    if (b < -8 && c < 12) return 'face';
    return b > -2 && b < 1 && c > -10 ? 'band' : 'hair';
  });
  return { mesh, kind, on: Uint8Array.from(kind, (k) => Number(k === 'hair')), paint: Uint8Array.from(kind, (k) => ({ hair: 0, face: 1, neck: 1, band: 2, spot: 2 })[k]!) };
}

it('takes the band in the hair along, and nothing else of the figure', () => {
  const { mesh, kind, on, paint } = head(), all = withBands(mesh, on, paint, SIZES)!;
  kind.forEach((k, t) => expect(all[t], k).toBe(Number(k === 'hair' || k === 'band')));
});
it('takes a bun with its ribbon along when the hair lies all round them', () => {
  const { mesh, kind, paint } = head(), { positions: p, indices: x } = mesh, high = kind.map((_, t) => (p[3 * x[3 * t]! + 2]! + p[3 * x[3 * t + 1]! + 2]! + p[3 * x[3 * t + 2]! + 2]!) / 3);
  // The band is hair here; the ribbon has the color of the neck's spot.
  const hair = kind.map((k) => k === 'hair' || k === 'band'), on = Uint8Array.from(high, (h, t) => Number(hair[t] && h < 15)), own = Uint8Array.from(high, (h, t) => (hair[t] ? (h > 15 && h < 16.5 ? 2 : 0) : paint[t]!));
  const all = withBands(mesh, on, own, SIZES)!;
  hair.forEach((yes, t) => expect(all[t]).toBe(Number(yes)));
});
it('sees the band through a thin line of shading round it, which goes along with it', () => {
  const { mesh, kind, on, paint } = head(), { positions: p, indices: x } = mesh, shade = Uint8Array.from(paint), line = kind.map((k, t) => { const b = (p[3 * x[3 * t]! + 1]! + p[3 * x[3 * t + 1]! + 1]! + p[3 * x[3 * t + 2]! + 1]!) / 3; return k === 'band' && (b < -1.6 || b > 0.6); });
  line.forEach((yes, t) => { if (yes) shade[t] = 3 + (t % 2); });
  const all = withBands(mesh, on, shade, SIZES)!;
  // Where the line meets the neck some specks of it may count to that.
  const missed = kind.filter((k, t) => k === 'band' && !all[t]).length, wrong = kind.filter((k, t) => k !== 'band' && k !== 'hair' && all[t]).length;
  expect(missed).toBeLessThan(0.03 * kind.filter((k) => k === 'band').length);
  expect(wrong).toBe(0);
});
it('takes the dark underside of a lock along: a color of its own between the hair, the band and the ear', () => {
  const { mesh, kind, on, paint } = head(), { positions: p, indices: x } = mesh, dark = Uint8Array.from(paint);
  // At the lower end of the band, to the side: most of its edge lies on the hair and the band together, the rest on the neck.
  const under = kind.map((k, t) => { const [a, b, c] = [0, 1, 2].map((i) => (p[3 * x[3 * t]! + i]! + p[3 * x[3 * t + 1]! + i]! + p[3 * x[3 * t + 2]! + i]!) / 3) as [number, number, number]; return (k === 'hair' || k === 'band') && a > 0 && c < -8.5 && b > -1 && b < 6; });
  under.forEach((yes, t) => { if (yes) { dark[t] = 4; on[t] = 0; } });
  const all = withBands(mesh, on, dark, SIZES)!;
  under.forEach((yes, t) => { if (yes) expect(all[t]).toBe(1); });
  kind.forEach((k, t) => { if (k === 'neck' || k === 'face') expect(all[t], k).toBe(0); });
});
it('leaves alone what is only beside the hair, what is large, and a figure with no band', () => {
  const { mesh, kind, on, paint } = head(), plain = Uint8Array.from(kind, (k) => Number(k === 'hair' || k === 'band'));
  expect(withBands(mesh, plain, paint, SIZES)).toBeNull();
  expect(withBands(mesh, on, paint, { ...SIZES, areaShare: 0.01 })).toBeNull();
  // The face borders on the hair for only a part of its edge, however small it may be.
  const face = Uint8Array.from(kind, (k) => Number(k === 'face'));
  expect(withBands(mesh, face, paint, { ...SIZES, areaShare: 100 })?.some((v, t) => v && kind[t] === 'neck') ?? false).toBe(false);
});
it('leaves something loose alone that touches neither the hair nor its band', () => {
  const { mesh, kind, on, paint } = head(), n = mesh.positions.length / 3, t = kind.length;
  // One triangle of 40 mm2 far away, of a color of its own.
  const more: TriMesh = { positions: Float32Array.from([...mesh.positions, 50, 0, 0, 60, 0, 0, 50, 8, 0]), indices: Uint32Array.from([...mesh.indices, n, n + 1, n + 2]) };
  const all = withBands(more, Uint8Array.from([...on, 0]), Uint8Array.from([...paint, 5]), SIZES)!;
  expect(all[kind.indexOf('band')]).toBe(1);
  expect(all[t]).toBe(0);
});
it('leaves an ear that shows through the hair on the head, with a band and without', () => {
  const { mesh, kind, on, paint } = head(), { positions: p, indices: x } = mesh;
  for (const radius of [3, 4, 6]) for (const band of [true, false]) {
    const ear = kind.map((_, t) => { const [a, b, c] = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as [number, number, number]; return Math.abs(a) > 10 && Math.hypot(b - 9, c) < radius; });
    const chosen = on.map((yes, t) => Number((yes || (!band && kind[t] === 'band')) && !ear[t])), own = paint.map((v, t) => (ear[t] ? 1 : !band && kind[t] === 'band' ? 0 : v));
    expect(ear.some(Boolean)).toBe(true);
    const all = withBands(mesh, chosen, own, SIZES);
    if (band) ear.forEach((yes, t) => { if (yes || kind[t] === 'band') expect(all![t]).toBe(Number(!yes)); });
    else expect(all).toBeNull();
  }
});
