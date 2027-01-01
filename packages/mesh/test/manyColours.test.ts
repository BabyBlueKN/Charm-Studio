/** Areas of a figure of several large colours, on made-up dolls whose true parts are known. */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { bodyFirst, colourCandidates, colourParts, figureParts, heldOrder, leftLoose, loadEngine, neighboursOf, paletteOf, severalColours, triangleArea, withoutShades, withoutSpecks, type ColourPart, type Engine, type ManyColourSizes } from '../src/index';
import { DOLL_PARTS, makeDoll, type Doll, type DollLook, type DollPart } from './doll';
import { FIGURES, makeFigure } from './figures';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const rgbAt = (d: Doll) => (t: number): [number, number, number] => [d.rgb[3 * t]!, d.rgb[3 * t + 1]!, d.rgb[3 * t + 2]!];
function look(d: Doll): { paint: Uint8Array; near: Int32Array; area: Float64Array } {
  const near = neighboursOf(d.mesh.indices, d.mesh.positions.length / 3), pal = paletteOf(d.mesh, d.rgb, D.filaments.most, D.manyColours.paletteOne);
  return { near, paint: withoutShades(d.mesh, withoutSpecks(d.mesh, pal.of, D.project.leastPatchMm2), pal.colours.map((c) => c.rgb), D.manyColours, rgbAt(d), near), area: Float64Array.from(d.truth, (_, t) => triangleArea(d.mesh.positions, d.mesh.indices, t)) };
}
/** How much of a true part lies in the planned part that has most of it, how much of that planned part is something else, and how much longer the planned edge is than the true one. */
function fit(d: Doll, parts: readonly ColourPart[], area: Float64Array, near: Int32Array, names: readonly DollPart[]): { share: number; other: number; ragged: number; part: ColourPart } {
  const mine = Uint8Array.from(d.truth, (q) => (names.includes(DOLL_PARTS[q]!) ? 1 : 0)), sum = (on: (t: number) => boolean): number => area.reduce((s, a, t) => s + (on(t) ? a : 0), 0);
  const edge = (on: Uint8Array): number => {
    const { positions: p, indices: x } = d.mesh;
    let l = 0;
    on.forEach((v, t) => { if (v) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !on[o]) { const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!; l += Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!); } } });
    return l;
  };
  const both = parts.map((q) => sum((t) => !!q.triangles[t] && !!mine[t])), i = both.indexOf(Math.max(...both)), part = parts[i]!;
  return { share: both[i]! / sum((t) => !!mine[t]), other: 1 - both[i]! / part.areaMm2, ragged: edge(part.triangles) / edge(mine), part };
}

describe.each<{ look: DollLook; whole: DollPart[][] }>([
  { look: 'round', whole: [['skirt'], ['bodice'], ['hair', 'braid'], ['arms'], ['sleeve left'], ['sleeve right'], ['flower'], ['braid flower'], ['low flower'], ['eye left'], ['eye right']] },
  { look: 'tall', whole: [['skirt', 'bodice'], ['hair'], ['arms'], ['sleeve left'], ['sleeve right'], ['flower'], ['eye left'], ['eye right']] },
])('a doll of several large colors, $look', ({ look: kind, whole }) => {
  let d: Doll, seen: ReturnType<typeof look>, parts: ColourPart[];
  beforeAll(() => { d = makeDoll(engine, kind); seen = look(d); parts = colourParts(d.mesh, seen.paint, D.manyColours, seen.near); });

  it('joins hair and face when it is taken for a figure of one body color: the fault, whole or halved by the way it faces', () => {
    const pal = paletteOf(d.mesh, d.rgb, D.filaments.most), old = colourCandidates(d.mesh, withoutSpecks(d.mesh, pal.of, D.project.leastPatchMm2), { ...D.partPlan, leastPatchMm2: D.project.leastPatchMm2 }, rgbAt(d));
    const share = (on: Uint8Array, part: DollPart): number => { const k = DOLL_PARTS.indexOf(part); let a = 0, all = 0; d.truth.forEach((q, t) => { if (q === k) { all += seen.area[t]!; if (on[t]) a += seen.area[t]!; } }); return a / all; };
    expect(old.some((c) => share(c.triangles, 'hair') > 0.4 && share(c.triangles, 'face') > 0.4)).toBe(true);
  });

  it('finds each true part as one area with an even edge, whole sleeves with their stripes among them', () => {
    expect(severalColours(d.mesh, seen.paint, D.manyColours)).toBe(true);
    const got = new Set<ColourPart>();
    for (const names of whole) {
      const f = fit(d, parts, seen.area, seen.near, names);
      expect(f.share, `${names} share`).toBeGreaterThan(0.9);
      expect(f.other, `${names} other`).toBeLessThan(0.08);
      expect(f.ragged, `${names} edge`).toBeLessThan(1.05);
      got.add(f.part);
    }
    expect(got.size).toBe(whole.length);
    // The face in front, without the neck behind the hair; and hardly anything beside these.
    expect(fit(d, parts, seen.area, seen.near, ['face']).other).toBeLessThan(0.05);
    expect(parts.length).toBeLessThanOrEqual(whole.length + 4);
  });

  it('makes no part of a wrong spot, and no triangle is in two parts', () => {
    const times = new Uint8Array(d.truth.length);
    for (const q of parts) q.triangles.forEach((v, t) => { if (v) times[t]!++; });
    expect(times.some((v) => v > 1)).toBe(false);
    // 24 spots are painted; each planned part is a true one or a piece of one that lies apart.
    for (const q of parts) { const by = new Map<number, number>(); q.triangles.forEach((v, t) => { if (v) by.set(d.truth[t]!, (by.get(d.truth[t]!) ?? 0) + seen.area[t]!); }); const most = [...by].sort((a, b) => b[1] - a[1]); const joined = most.filter(([k]) => whole.find((w) => w.includes(DOLL_PARTS[most[0]![0]]!))?.includes(DOLL_PARTS[k]!) || k === most[0]![0]).reduce((s, [, a]) => s + a, 0); expect(joined / q.areaMm2).toBeGreaterThan(0.9); }
  });
});

it('makes no part of a single stripe of a striped shirt', () => {
  const made = makeFigure(engine, FIGURES.find((f) => f.id === 'stripes-and-dots')!), d = made as unknown as Doll, seen = look(d), shirt = made.names.indexOf('shirt');
  const stripes = (sizes: ManyColourSizes = D.manyColours): number => colourParts(d.mesh, seen.paint, sizes, seen.near).filter((q) => { let on = 0; q.triangles.forEach((v, t) => { if (v && d.truth[t] === shirt) on += seen.area[t]!; }); return q.kind !== 'small' && on > 0.9 * q.areaMm2 && q.areaMm2 < 450; }).length;
  expect(stripes()).toBe(0);
  // What is small is joined with the thing it lies on later, in the plan by shape. By the width alone the wide one on the shoulders would stay.
  expect(stripes({ ...D.manyColours, stripeShare: 1 })).toBe(1);
}, 60_000);

it('leaves a figure of one body color, or of one that its head and legs have, to the other plan', () => {
  const box = (paint: (z: number, y: number) => number): boolean => {
    const s = engine.Manifold.sphere(1, 64).scale([30, 25, 75]).getMesh(), m = { positions: Float32Array.from(s.vertProperties), indices: Uint32Array.from(s.triVerts) }, n = m.indices.length / 3;
    return severalColours(m, Uint8Array.from({ length: n }, (_, t) => { const v = m.indices[3 * t]!; return paint(m.positions[3 * v + 2]!, m.positions[3 * v + 1]!); }), D.manyColours);
  };
  // A body with a belly and a shell; the same with a hat; a dress with a face and hair above it; hair that is the largest colour over a skirt.
  expect(box((z, y) => (Math.abs(z) < 25 ? (y < -12 ? 1 : y > 12 ? 2 : 0) : 0))).toBe(false);
  expect(box((z, y) => (z > 60 ? 3 : Math.abs(z) < 25 && y < -12 ? 1 : 0))).toBe(false);
  // One body colour, lying on its back: two others below, none of it.
  expect(box((z) => (z < -45 ? 1 : z < -25 ? 2 : 0))).toBe(false);
  expect(box((z, y) => (z < 25 ? 0 : y < 0 ? 1 : 2))).toBe(true);
  expect(box((z, y) => (z < -15 ? 1 : y < -10 ? 2 : 0))).toBe(true);
});

it('puts the skirt first as the body, also where the hair is larger, and keeps who lies beside whom', () => {
  const d = makeDoll(engine, 'round'), { paint, near } = look(d), parts = colourParts(d.mesh, paint, D.manyColours, near), first = bodyFirst(d.mesh, parts, D.manyColours);
  const most = (q: ColourPart): string => { const n = DOLL_PARTS.map(() => 0); q.triangles.forEach((v, t) => { if (v) n[d.truth[t]!]!++; }); return DOLL_PARTS[n.indexOf(Math.max(...n))]!; };
  expect(most(first[0]!)).toBe('skirt');
  // The same with another order to begin with: the largest first is the hair.
  const hair = parts.findIndex((q) => most(q) === 'hair'), order = [hair, ...parts.map((_, i) => i).filter((i) => i !== hair)], to = new Map(order.map((o, i) => [o, i]));
  const turned = bodyFirst(d.mesh, order.map((o) => ({ ...parts[o]!, beside: new Map([...parts[o]!.beside].map(([k, l]) => [to.get(k)!, l])) })), D.manyColours);
  expect(most(turned[0]!)).toBe('skirt');
  turned.forEach((q, i) => q.beside.forEach((l, k) => expect(turned[k]!.beside.get(i), `${i} beside ${k}`).toBeCloseTo(l, 3)));
  // All at once, as the plan does it.
  const all = figureParts(d.mesh, withoutSpecks(d.mesh, paletteOf(d.mesh, d.rgb, D.filaments.most, D.manyColours.paletteOne).of, D.project.leastPatchMm2), paletteOf(d.mesh, d.rgb, D.filaments.most, D.manyColours.paletteOne).colours.map((c) => c.rgb), rgbAt(d), D.manyColours)!;
  expect(all.parts.map(most)).toEqual(first.map(most));
});

it('takes brown hair for no shade of the skin beside it, however soft the line between them, but a darker fold for one of the dress', () => {
  // A strip of triangles that goes from one colour to the other in small steps, so that the line between the two is soft.
  const n = 60, positions = Float32Array.from({ length: 6 * (n + 1) }, (_, i) => (i % 3 === 0 ? Math.floor(i / 6) : i % 3 === 1 ? 10 * (Math.floor(i / 3) % 2) : 0)), indices = Uint32Array.from({ length: n }, (_, i) => i).reduce<number[]>((l, i) => [...l, 2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3], []);
  const merged = (a: [number, number, number], b: [number, number, number]): number => {
    const at = (t: number): [number, number, number] => { const s = Math.min(1, Math.max(0, (t - 50) / 20)); return a.map((v, k) => Math.round(v + s * (b[k]! - v))) as [number, number, number]; };
    return new Set(withoutShades({ positions, indices: Uint32Array.from(indices) }, Uint8Array.from({ length: 2 * n }, (_, t) => +(t >= 60)), [a, b], D.manyColours, at)).size;
  };
  expect(merged([101, 44, 23], [252, 203, 191])).toBe(2);
  expect(merged([253, 207, 85], [168, 127, 21])).toBe(1);
});

/** A flat sheet of squares of `mm`, painted by the middle of each; nothing on it is a groove unless `high` bends it. */
function sheet(wide: number, tall: number, mm: number, colour: (x: number, y: number) => number, high: (x: number, y: number) => number = () => 0): { mesh: { positions: Float32Array; indices: Uint32Array }; paint: Uint8Array; near: Int32Array; area: Float64Array } {
  const a = Math.round(wide / mm), b = Math.round(tall / mm), positions = new Float32Array(3 * (a + 1) * (b + 1)), indices = new Uint32Array(6 * a * b), paint = new Uint8Array(2 * a * b);
  for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) positions.set([i * mm, high(i * mm, j * mm), j * mm], 3 * (j * (a + 1) + i));
  for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const v = j * (a + 1) + i, s = j * a + i; indices.set([v, v + 1, v + a + 2, v, v + a + 2, v + a + 1], 6 * s); paint[2 * s] = paint[2 * s + 1] = colour((i + 0.5) * mm, (j + 0.5) * mm); }
  const mesh = { positions, indices };
  return { mesh, paint, near: neighboursOf(indices, positions.length / 3), area: Float64Array.from(paint, (_, t) => triangleArea(positions, indices, t)) };
}

describe('what belongs together, and what would fall off', () => {
  // A dress, with a white hem below it: its left half has thin lines of the colour of the dress, as a picture paints them.
  const DRESS = 0, WHITE = 1, hem = (x: number, y: number): number => (y > 14 ? DRESS : x < 60 && Math.floor(x / 1.5) % 3 === 0 && y < 12.5 ? DRESS : WHITE);
  const whites = (s: ReturnType<typeof sheet>): ColourPart[] => colourParts(s.mesh, s.paint, D.manyColours, s.near).filter((q) => q.colour === WHITE);

  it('takes a hem that is half a pattern and half plain for one part', () => {
    const list = whites(sheet(120, 150, 0.75, hem));
    expect(list.length).toBe(1);
    expect(list[0]!.areaMm2).toBeGreaterThan(0.9 * 120 * 14);
  });

  it('takes a hem for one part that a narrow fold of the dress parts, but not one that lies far apart', () => {
    const split = (gap: number): number => whites(sheet(120, 150, 0.75, (x, y) => (y < 14 && Math.abs(x - 60) > gap / 2 ? WHITE : DRESS))).length;
    expect(split(3)).toBe(1);
    expect(split(12)).toBe(2);
  });

  it('makes no part of a stain in a groove in nearly the color around it, but one of a flower there', () => {
    // A round dent of 5 mm radius with a sharp rim, on a sheet of hair.
    const inside = (x: number, y: number): boolean => Math.hypot(x - 60, y - 75) < 5, s = sheet(120, 150, 0.75, (x, y) => (inside(x, y) ? 1 : 0), (x, y) => (inside(x, y) ? -3 : 0));
    const count = (rgb: [number, number, number], on: [number, number, number] = [97, 44, 22]): number => colourParts(s.mesh, s.paint, D.manyColours, s.near, [on, rgb]).length;
    expect(count([120, 74, 11])).toBe(1);
    expect(count([251, 193, 207])).toBe(2);
    // Shade in a fold of a gold dress, and a brown button on it that is no shade.
    expect(count([140, 97, 13], [253, 207, 85])).toBe(1);
    expect(count([120, 60, 60], [253, 207, 85])).toBe(2);
  });
  it('keeps the white of an eye with the eye, though it counts as skin, and leaves a blush and shade beside it', () => {
    const SKIN: [number, number, number] = [252, 203, 191], at = (x: number, y: number): number => Math.hypot(x - 60, y - 75);
    const eye = (white: [number, number, number]): number => {
      const s = sheet(120, 150, 0.75, (x, y) => (at(x, y) < 6 && x > 57 ? 1 : 0)), beside = (t: number): boolean => { const v = 3 * s.mesh.indices[3 * t]!, x = s.mesh.positions[v]!, y = s.mesh.positions[v + 2]!; return at(x, y) < 6 && x <= 57; };
      const parts = colourParts(s.mesh, s.paint, { ...D.manyColours, grooveShare: 0 }, s.near, [SKIN, [11, 9, 8]], (t) => (s.paint[t] === 1 ? [11, 9, 8] : beside(t) ? white : SKIN));
      return parts.find((q) => q.colour === 1)!.areaMm2;
    };
    const plain = eye(SKIN);
    expect(eye([215, 214, 212])).toBeGreaterThan(plain + 15);
    expect(Math.abs(eye([240, 150, 150]) - plain)).toBeLessThan(2);
  });
  it('takes off what nothing would hold, but not what lies on the body', () => {
    // From below: the body, hair, a band, a bun; and a patch on the body.
    const s = sheet(60, 100, 1, (x, y) => (y < 40 ? (x > 20 && x < 30 && y > 10 && y < 20 ? 4 : 0) : y < 70 ? 1 : y < 76 ? 2 : 3)), of = (c: number): Uint8Array => Uint8Array.from(s.paint, (v) => (v === c ? 1 : 0));
    expect(leftLoose(s.near, s.area, of(0), [of(1), of(3)], [of(4), of(2)], 20)).toEqual([1]);
    // While the bun stays on, or the hair, the band has something to hold it, or takes the bun along: that is no part of its own.
    expect(leftLoose(s.near, s.area, of(0), [of(3)], [of(2), of(1)], 20)).toEqual([]);
    expect(leftLoose(s.near, s.area, of(0), [of(1), of(3)], [of(4), of(2)], 1000)).toEqual([]);
    // The band comes off after the bun it holds; all else stays in the order it was given, and so does everything when only small bits would drop.
    const order = heldOrder(s.near, s.area, of(0), [of(2), of(3), of(1)], 20);
    expect(order.indexOf(0)).toBeGreaterThan(order.indexOf(1));
    expect(order.slice().sort()).toEqual([0, 1, 2]);
    expect(heldOrder(s.near, s.area, of(0), [of(2), of(3), of(1)], 1e6)).toEqual([0, 1, 2]);
  });
});
