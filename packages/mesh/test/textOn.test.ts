import { beforeAll, describe, expect, it } from 'vitest';
import { modelTextDefaults as D } from '@charm-studio/defaults';
import { checkMesh, loadEngine, makeTexts, showText, textAt, textSurface, turnFor, volume, withTexts, type Engine, type TextOn, type TextOnMade, type TextOnSizes, type TriMesh, type Vec3 } from '../src/index';
import { crossings } from '../src/crossings';
import { settle } from '../src/textOnSolid';
import { toTriangle, TriTree } from '../src/tree';
import { box, sphere } from './shapes';

const sizes: TextOnSizes = { ...D, ...D.map };
/** An "o" and an "i" with its dot: a ring with a hole, a bar and a small square. Capital height 8 mm. */
const circle = (x: number, y: number, r: number, n = 40, back = false): [number, number][] => Array.from({ length: n }, (_, i) => { const a = ((back ? -1 : 1) * 2 * Math.PI * i) / n; return [x + r * Math.cos(a), y + r * Math.sin(a)]; });
const rect = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const LETTERS = [{ outer: circle(-3, 0, 3), holes: [circle(-3, 0, 1.6, 30, true)] }, { outer: rect(2, -3, 1.4, 4), holes: [] }, { outer: rect(2, 2, 1.4, 1.4), holes: [] }];
/** Whether a corner of one outline lies in the other. */
const inside = (a: [number, number][], b: [number, number][]): boolean => a.some(([x, y]) => b.reduce((odd, [px, py], i) => { const [qx, qy] = b[(i + 1) % b.length]!; return (py > y) !== (qy > y) && x < px + ((qx - px) * (y - py)) / (qy - py) ? !odd : odd; }, false));
const AREA = LETTERS.reduce((a, g) => { const s = (r: [number, number][]) => Math.abs(r.reduce((k, p, i) => { const q = r[(i + 1) % r.length]!; return k + p[0] * q[1] - p[1] * q[0]; }, 0) / 2); return a + s(g.outer) - g.holes.reduce((k, h) => k + s(h), 0); }, 0);
const text = (point: Vec3, normal: Vec3, more: Partial<TextOn> = {}): TextOn => ({ regions: LETTERS, point, normal, turnDeg: 0, raised: true, depthMm: 0.8, letterMm: 8, ...more });

/** A closed cylinder standing on the plate, its side of tall narrow triangles, as a CAD program makes them. */
function post(r: number, h: number, n: number): TriMesh {
  const p: number[] = [0, 0, 0, 0, 0, h], x: number[] = [];
  for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n; p.push(r * Math.cos(a), r * Math.sin(a), 0, r * Math.cos(a), r * Math.sin(a), h); }
  for (let i = 0; i < n; i++) { const a = 2 + 2 * i, b = 2 + 2 * ((i + 1) % n); x.push(0, b, a, 1, a + 1, b + 1, a, b, b + 1, a, b + 1, a + 1); }
  return { positions: Float32Array.from(p), indices: Uint32Array.from(x) };
}

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const problems = (m: TextOnMade) => m.problems.map((p) => p.problem);
/** Closed, and the cutting library takes it as a solid. */
function sound(m: TriMesh): void {
  const h = checkMesh(engine, m);
  expect(h.issues).toEqual([]); // nothing passes through itself either, which `ready` alone would allow
  expect(h.ready).toBe(true);
  const mesh = new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices });
  mesh.merge();
  const solid = new engine.Manifold(mesh);
  expect(solid.status()).toBe('NoError');
  expect(solid.volume()).toBeCloseTo(volume(m), 0);
  solid.delete();
}
/** How far the faces of the letters are from a surface, least and most, by all their corners. */
function heights(m: TextOnMade, base: TriMesh, off: (p: Vec3) => number, wanted = 0.8): { least: number; most: number; corners: number } {
  const all = withTexts(base, m), n = base.positions.length / 3;
  let least = Infinity, most = -Infinity, corners = 0;
  for (let i = 0; i < m.from.length; i++) for (let k = 0; k < 3; k++) {
    const v = m.faces[3 * i + k]!;
    if (v < n) continue;
    const h = off([all.positions[3 * v]!, all.positions[3 * v + 1]!, all.positions[3 * v + 2]!]);
    if (Math.abs(h) < wanted / 2) continue; // the foot of a wall
    least = Math.min(least, h); most = Math.max(most, h); corners++;
  }
  return { least, most, corners };
}

describe('text on a model', () => {
  it('stands exactly as high as asked on a flat side, raised and sunken, with the hole of a letter open', () => {
    const base = box(40, 10, 20), at: Vec3 = [20, 0, 10], n: Vec3 = [0, -1, 0];
    for (const raised of [true, false]) {
      const made = makeTexts(base, [text(at, n, { raised })], sizes), all = withTexts(base, made), h = heights(made, base, (p) => -p[1]);
      expect(problems(made)).toEqual([]);
      expect(h.corners).toBeGreaterThan(100);
      expect(h.least).toBeCloseTo(raised ? 0.8 : -0.8, 5);
      expect(h.most).toBeCloseTo(raised ? 0.8 : -0.8, 5);
      expect(volume(all) - volume(base)).toBeCloseTo((raised ? 1 : -1) * 0.8 * AREA, 2);
      sound(all);
    }
  });

  it('reads the right way round, upright, and turns to the left', () => {
    const base = box(40, 40, 20), foot = (turnDeg: number, normal: Vec3, point: Vec3) => {
      const made = makeTexts(base, [text(point, normal, { turnDeg, regions: [{ outer: rect(5, 1, 2, 1), holes: [] }] })], sizes), p = made.points;
      return [0, 1, 2].map((d) => { let lo = Infinity, hi = -Infinity; for (let i = d; i < p.length; i += 3) { lo = Math.min(lo, p[i]!); hi = Math.max(hi, p[i]!); } return Math.round(((lo + hi) / 2) * 10) / 10; });
    };
    expect(foot(0, [0, -1, 0], [20, 0, 10])).toEqual([26, -0.4, 11.5]); // from the front: x to the right
    expect(foot(0, [0, 1, 0], [20, 40, 10])).toEqual([14, 40.4, 11.5]); // from behind
    expect(foot(0, [0, 0, 1], [20, 20, 20])).toEqual([26, 21.5, 20.4]); // from above
    expect(foot(90, [0, -1, 0], [20, 0, 10])).toEqual([18.5, -0.4, 16]);
    expect(turnFor([0, -1, 0], [0.1, 0, 1])).toBe(0);
    expect(turnFor([0, 0, 1], [1, 0, 0])).toBe(-90);
  });

  it.each([[true, 0.8], [false, 0.6]])('wraps round a post at the same height everywhere (raised: %s)', (raised, depthMm) => {
    const base = post(12, 30, 96), made = makeTexts(base, [text([0, -12, 15], [0, -1, 0], { raised, depthMm })], sizes), h = heights(made, base, (p) => Math.hypot(p[0], p[1]) - 12, depthMm), all = withTexts(base, made);
    expect(problems(made)).toEqual([]);
    // Between the 96 flats of the post the surface itself is up to 0.007 mm further in.
    expect(h.least).toBeGreaterThan((raised ? depthMm : -depthMm) - 0.01);
    expect(h.most).toBeLessThan((raised ? depthMm : -depthMm) + 0.01);
    // Not stretched: the "o" is as wide round the post as it is high.
    const p = made.points, wide = [Infinity, -Infinity], high = [Infinity, -Infinity];
    for (let i = 0; i < p.length; i += 3) { const u = (Math.atan2(p[i]!, -p[i + 1]!)) * 12; if (u < 0.5) { wide[0] = Math.min(wide[0]!, u); wide[1] = Math.max(wide[1]!, u); high[0] = Math.min(high[0]!, p[i + 2]!); high[1] = Math.max(high[1]!, p[i + 2]!); } }
    expect(wide[1]! - wide[0]!).toBeCloseTo(6, 1);
    expect(high[1]! - high[0]!).toBeCloseTo(6, 1);
    sound(all);
  });

  it.each([true, false])('follows a ball (raised: %s)', (raised) => {
    const base = sphere(15, 48), n: Vec3 = [0.6, -0.64, 0.48], made = makeTexts(base, [text([15 * n[0], 15 * n[1], 15 * n[2]], n, { raised })], sizes), s = raised ? 1 : -1, h = heights(made, base, (p) => Math.hypot(...p) - 15), all = withTexts(base, made);
    expect(problems(made)).toEqual([]);
    expect(Math.min(s * h.least, s * h.most)).toBeGreaterThan(0.77);
    expect(Math.max(s * h.least, s * h.most)).toBeLessThan(0.825);
    expect(Math.abs(volume(all) - volume(base))).toBeGreaterThan(0.93 * 0.8 * AREA);
    expect(Math.abs(volume(all) - volume(base))).toBeLessThan(1.09 * 0.8 * AREA);
    sound(all);
  });

  /** A skirt: a wide cone with folds from top to hem, `deep` from the bottom of a fold to its top, and a little roughness, closed above and below. */
  function skirt(deep: number, folds = 26): TriMesh {
    const n = 720, m = 120, p: number[] = [], x: number[] = [], r = (a: number, z: number): number => 30 - 0.35 * z + (deep / 2) * Math.sin(folds * a + 0.03 * z) + 0.03 * Math.sin(97 * a + 5 * z);
    for (let j = 0; j <= m; j++) for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n, z = (40 * j) / m; p.push(r(a, z) * Math.sin(a), -r(a, z) * Math.cos(a), z); }
    p.push(0, 0, 0, 0, 0, 40);
    for (let i = 0; i < n; i++) { const o = (i + 1) % n; for (let j = 0; j < m; j++) { const a = j * n + i, b = j * n + o; x.push(a, b, b + n, a, b + n, a + n); } x.push((m + 1) * n, o, i, (m + 1) * n + 1, m * n + i, m * n + o); }
    return { positions: Float32Array.from(p), indices: Uint32Array.from(x) };
  }
  // Seen on a real skirt, 2026-12-26: the corner of a letter over a pleat that turns under itself got a ragged side, and nothing said so.
  it('says when a letter hangs over a pleat that turns under itself, and only then', () => {
    const leaning = (middle: number): TriMesh => {
      const m = skirt(0), p = m.positions.slice();
      for (let i = 0; i < p.length - 6; i += 3) {
        const a = Math.atan2(p[i]!, -p[i + 1]!), r = Math.hypot(p[i]!, p[i + 1]!), w = Math.exp(-(((a - middle) / 0.06) ** 2)), q = a + (4 * w) / r, l = r + 2 * w;
        p[i] = l * Math.sin(q); p[i + 1] = -l * Math.cos(q);
      }
      return { positions: p, indices: m.indices };
    };
    const said = (m: TriMesh) => { const made = makeTexts(m, [text([0, -30 + 0.35 * 18, 18], [0, -0.94, 0.33])], sizes, engine); expect(made.faces.length).toBeGreaterThan(0); sound(withTexts(m, made)); return problems(made); };
    expect(said(leaning(0.6))).toEqual([]);
    expect(said(leaning(-0.1))).toEqual(['fold']);
    // Sunken there, the sides pass through each other by a few hundredths. No such file is made: the letters are taken out as a solid instead.
    const m = leaning(-0.1), two = [text([0, -30 + 0.35 * 18, 18], [0, -0.94, 0.33], { raised: false }), text([0, 30 - 0.35 * 18, 18], [0, 0.94, 0.33])];
    expect(makeTexts(m, two, sizes).problems.filter((p) => p.problem !== 'fold')).toEqual([{ text: 0, problem: 'tangled' }]);
    const made = makeTexts(m, two, sizes, engine), all = withTexts(m, made);
    expect(made.problems).toEqual([{ text: 0, problem: 'fold' }]);
    sound(all);
    expect(new Set(made.text)).toEqual(new Set([-1, 0, 1]));
    // Nothing away from the letters is another triangle than before, and each new one lies on the one it names.
    const tree = new TriTree(m.positions, m.indices);
    for (const t of made.drop) expect(Math.hypot(...[0, 2].map((d) => m.positions[3 * m.indices[3 * t]! + d]! - [0, 0, 18][d]!))).toBeLessThan(11);
    for (let i = 0; i < made.from.length; i++) if (made.text[i] === -1) {
      const [a, b, c] = [0, 1, 2].map((k): Vec3 => { const v = made.faces[3 * i + k]!; return [all.positions[3 * v]!, all.positions[3 * v + 1]!, all.positions[3 * v + 2]!]; }) as [Vec3, Vec3, Vec3], mid = (p: Vec3, q: Vec3): Vec3 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
      // Skin, and not a side of a letter: the sides leave the surface somewhere.
      if ([mid(a, b), mid(b, c), mid(c, a), mid(mid(a, b), c)].some((q) => tree.nearest(...q) > 1e-4)) continue;
      const o = [0, 1, 2].map((k) => 3 * m.indices[3 * made.from[i]! + k]!) as [number, number, number], size = Math.hypot(...[0, 1, 2].map((d) => (b[(d + 1) % 3]! - a[(d + 1) % 3]!) * (c[(d + 2) % 3]! - a[(d + 2) % 3]!) - (b[(d + 2) % 3]! - a[(d + 2) % 3]!) * (c[(d + 1) % 3]! - a[(d + 1) % 3]!)));
      if (size > 1e-4) expect(Math.sqrt(toTriangle(m.positions, ...o, ...mid(mid(a, b), c)))).toBeLessThan(1e-3);
    }
  });
  // Seen on a real skirt, 2026-12-27: clicked on the flank of a pleat, the whole line sloped.
  it('lies level on a pleated skirt, whichever way the pleat that was clicked faces', () => {
    const base = skirt(2), z = 18, tree = new TriTree(base.positions, base.indices);
    let at = 60;
    tree.ray([0, -60, z], [0, 1, 0], (_t, d) => { at = Math.min(at, d); });
    for (const side of [-0.6, 0, 0.6]) {
      const l = Math.hypot(side, 0.94, 0.33), { frame, corners } = showText(textSurface(base), text([0, at - 60, z], [side / l, -0.94 / l, 0.33 / l]), sizes), high = corners.map((i) => frame[3 * i + 2]!);
      // The two lower corners of the line round it are 7 mm apart, and so are the upper ones.
      expect(Math.abs(high[0]! - high[1]!)).toBeLessThan(0.7);
      expect(Math.abs(high[3]! - high[2]!)).toBeLessThan(0.7);
    }
  });
  // The trial of 2026-12-26: letters laid straight on such folds sank by half and crossed the skin over 9,000 times.
  it.each([[1, true], [1, false], [1.5, true], [2, true], [2, false]])('runs evenly over folds %s mm deep (raised: %s), and nothing crosses', (deep, raised) => {
    const base = skirt(deep), z = 18, r = 30 - 0.35 * z, line = [0, 1, 2, 3].flatMap((k) => LETTERS.map((g) => ({ outer: g.outer.map(([x, y]): [number, number] => [x + 10.5 * (k - 1.5), y]), holes: g.holes.map((h) => h.map(([x, y]): [number, number] => [x + 10.5 * (k - 1.5), y])) })));
    const tree = new TriTree(base.positions, base.indices), from: Vec3 = [0, -60, z];
    let at = 60;
    tree.ray(from, [0, 1, 0], (_t, d) => { at = Math.min(at, d); });
    const made = makeTexts(base, [text([0, at - 60, z], [0, -0.94, 0.33], { regions: line, raised })], sizes), all = withTexts(base, made);
    expect(problems(made)).toEqual([]);
    sound(all);
    const crossings = (m: TriMesh) => checkMesh(engine, m).issues.find((i) => i.kind === 'self-intersecting')?.count ?? 0;
    expect(crossings(base)).toBe(0);
    expect(crossings(all)).toBe(0);
    // Every letter over its whole length: its face is at least the asked height off the skin, all along, and runs smoothly.
    const n = base.positions.length / 3, cone = (q: Vec3) => (Math.hypot(q[0], q[1]) - (30 - 0.35 * q[2])) * Math.cos(Math.atan(0.35)), faces: { off: number; from: number; side: number }[] = [];
    for (let i = 0; i < made.from.length; i++) {
      const q = [0, 1, 2].map((k): Vec3 => { const v = made.faces[3 * i + k]!; return [all.positions[3 * v]!, all.positions[3 * v + 1]!, all.positions[3 * v + 2]!]; }), mid = [0, 1, 2].map((d) => (q[0]![d]! + q[1]![d]! + q[2]![d]!) / 3) as Vec3, away = cone(mid);
      // Its faces only, not its sides: those run from the skin up to it.
      const e = [1, 2].map((k) => [0, 1, 2].map((d) => q[k]![d]! - q[0]![d]!)) as [Vec3, Vec3], w: Vec3 = [e[0][1] * e[1][2] - e[0][2] * e[1][1], e[0][2] * e[1][0] - e[0][0] * e[1][2], e[0][0] * e[1][1] - e[0][1] * e[1][0]];
      if ((w[0] * mid[0] + w[1] * mid[1]) / (Math.hypot(...w) * Math.hypot(mid[0], mid[1]) || 1) < 0.7) continue;
      const skin = tree.nearest(...mid);
      if (made.faces.slice(3 * i, 3 * i + 3).every((v) => v >= n) && skin > 0.45) faces.push({ off: away, from: skin, side: Math.atan2(mid[0], -mid[1]) * r });
    }
    const face = faces.filter((f) => (raised ? f.off > deep / 2 : f.off < -deep / 2)), off = face.map((f) => f.off), mean = off.reduce((a, b) => a + b, 0) / off.length;
    expect(Math.max(...off) - Math.min(...off)).toBeLessThan(0.45); // the folds went up and down by `deep`
    expect(Math.abs(mean)).toBeGreaterThan(deep / 2 + 0.6);
    expect(Math.abs(mean)).toBeLessThan(deep / 2 + 1.15);
    // All four "o" and "i" are there, over their whole width.
    for (let k = 0; k < 4; k++) for (const x of [-5.3, -0.7, 2.7]) expect(face.some((f) => Math.abs(f.side - (10.5 * (k - 1.5) + x)) < 0.8)).toBe(true);
  });

  it('touches nothing else: every other triangle, and the model itself, stay as they are', () => {
    const base = sphere(15, 48), before = base.positions.slice(), made = makeTexts(base, [text([0, -15, 0], [0, -1, 0])], sizes), all = withTexts(base, made), gone = new Set(made.drop);
    expect(base.positions).toEqual(before);
    expect(gone.size).toBeGreaterThan(20);
    for (let t = 0; t < base.indices.length / 3; t++) if (!gone.has(t)) expect(all.indices.slice(3 * t, 3 * t + 3)).toEqual(base.indices.slice(3 * t, 3 * t + 3));
    // What is new names the triangle whose colour it keeps, and the text whose colour it takes.
    expect([...made.from].every((t) => gone.has(t))).toBe(true);
    expect(new Set(made.text)).toEqual(new Set([-1, 0]));
  });

  it('keeps the sides of sunken letters the colour of the model, and gives those of raised ones to the text', () => {
    const base = box(40, 10, 20), of = (raised: boolean) => { const m = makeTexts(base, [text([20, 0, 10], [0, -1, 0], { raised })], sizes), t = new TriTree(base.positions, base.indices); return m.text.reduce((k, x, i) => { const v = m.faces[3 * i]!, w = m.faces[3 * i + 1]!, d = (q: number) => (q < 8 ? 0 : t.nearest(m.points[3 * (q - 8)]!, m.points[3 * (q - 8) + 1]!, m.points[3 * (q - 8) + 2]!)); return k + (x === 0 && Math.max(d(v), d(w)) - Math.min(d(v), d(w), d(m.faces[3 * i + 2]!)) > 0.5 ? 1 : 0); }, 0); };
    expect(of(false)).toBe(0);
    expect(of(true)).toBeGreaterThan(60);
  });

  it('puts several texts on one model, also on the same triangle', () => {
    const base = box(60, 10, 20), made = makeTexts(base, [text([15, 0, 10], [0, -1, 0]), text([40, 0, 10], [0, -1, 0], { raised: false }), text([30, 5, 20], [0, 0, 1])], sizes);
    expect(problems(made)).toEqual([]);
    expect(new Set(made.text)).toEqual(new Set([-1, 0, 1, 2]));
    expect(volume(withTexts(base, made)) - volume(base)).toBeCloseTo(0.8 * AREA, 1);
    sound(withTexts(base, made));
  });

  it('says when a place will not do, and leaves that text out', () => {
    const slab = box(40, 10, 20), of = (t: TextOn, base = slab) => { const m = makeTexts(base, [t], sizes); return [problems(m), m.faces.length] as const; };
    expect(of(text([39, 0, 10], [0, -1, 0]))).toEqual([['sharp'], 0]); // half over the corner
    expect(of(text([20, 0, 10], [0, -1, 0], { raised: false, depthMm: 11 }))).toEqual([['through'], 0]);
    expect(of(text([20, 0, 10], [0, -1, 0], { raised: false, depthMm: 9.6 }))[0]).toEqual(['thin']);
    expect(of(text([0, -1, 10], [0, -1, 0]), post(1, 20, 32))).toEqual([['no-room'], 0]); // longer than the way round
    const open: TriMesh = { positions: slab.positions, indices: slab.indices.slice(0, 18) }; // one side and the bottom, no more
    expect(of(text([39, 0, 10], [0, -1, 0]), open)).toEqual([['no-room'], 0]);
    // On an open model the text is made, and there are no more open places than before.
    const m = makeTexts(open, [text([20, 0, 10], [0, -1, 0])], sizes), count = (x: TriMesh) => checkMesh(engine, x).issues.find((i) => i.kind === 'open')?.count;
    expect(problems(m)).toEqual([]);
    expect(count(withTexts(open, m))).toBe(count(open));
  });

  /** Two or more closed shapes joined, or the later ones taken out of the first. */
  function joined(shapes: TriMesh[], cut = false): TriMesh {
    const all = shapes.map((m) => { const mesh = new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }); mesh.merge(); return new engine.Manifold(mesh); });
    const one = cut ? engine.Manifold.difference(all) : engine.Manifold.union(all), { vertProperties, triVerts } = one.getMesh();
    [...all, one].forEach((m) => m.delete());
    return { positions: Float32Array.from(vertProperties), indices: Uint32Array.from(triVerts) };
  }
  const moved = (m: TriMesh, by: Vec3): TriMesh => ({ positions: m.positions.map((v, i) => v + by[i % 3]!), indices: m.indices });
  // The independent review of 2026-12-27: each of these was made, crossed itself, and nothing said so.
  it('looks at the finished shape: two sunken texts from both sides of a wall that meet in it are refused', () => {
    const base = box(40, 2, 20), bar = [{ outer: rect(-3, -3, 6, 6), holes: [] }], front = (depthMm: number) => text([20, 0, 10], [0, -1, 0], { regions: bar, raised: false, depthMm }), back = (depthMm: number) => text([21, 2, 10], [0, 1, 0], { regions: bar, raised: false, depthMm });
    const both = makeTexts(base, [front(1.1), back(1.1)], sizes);
    expect(both.problems).toEqual([{ text: 0, problem: 'through' }, { text: 1, problem: 'through' }]);
    expect(both.faces).toHaveLength(0);
    // They do not meet, and less is left between them than may be.
    expect(problems(makeTexts(base, [front(0.7), back(0.7)], sizes))).toEqual(['thin', 'thin']);
    // Beside each other in the wall, corner to corner, it is as thin.
    expect(problems(makeTexts(base, [front(0.95), text([26.2, 2, 10], [0, 1, 0], { regions: bar, raised: false, depthMm: 0.95 })], sizes))).toEqual(['thin', 'thin']);
    expect(problems(makeTexts(base, [front(0.5), back(0.5)], sizes))).toEqual([]);
  });
  it('is refused where a wall is too thin for it, however thin it is and however small the place', () => {
    const sunken = (base: TriMesh, depthMm = 0.6) => { const m = makeTexts(base, [text([20, 0, 10], [0, -1, 0], { raised: false, depthMm })], sizes); return [problems(m), m.faces.length] as const; };
    expect(sunken(box(40, 0.04, 20))).toEqual([['through'], 0]);
    expect(sunken(box(40, 1.2, 20))).toEqual([['thin'], 0]);
    // A little hollow behind the ring of the "o" alone: 1.2 x 1.2 mm, up to 0.4 or 1 mm from the front.
    const hollow = (left: number) => joined([box(40, 10, 20), moved(box(1.2, 10, 1.2), [14.1, left, 9.4])], true);
    expect(sunken(hollow(0.4))).toEqual([['through'], 0]);
    expect(sunken(hollow(1))).toEqual([['thin'], 0]);
    expect(sunken(hollow(1.6))[0]).toEqual([]);
  });
  // The second review, 2026-12-27: a floor that just came out at the back, or just did not, was made and not said.
  it('sees a floor that touches the back of a wall, comes out by a hair, or leaves a film', () => {
    const at = (wall: number) => { const m = makeTexts(box(40, wall, 20), [text([20, 0, 10], [0, -1, 0], { regions: [{ outer: rect(-3, -3, 6, 6), holes: [] }], raised: false, depthMm: 0.6 })], sizes, engine); return [problems(m)[0], m.faces.length]; };
    for (const wall of [0.55, 0.59, 0.5999, 0.59999, 0.6, 0.60001, 0.6005]) expect(at(wall), String(wall)).toEqual(['through', 0]);
    for (const wall of [0.602, 0.7, 1.39, 1.399]) expect(at(wall), String(wall)).toEqual(['thin', 0]);
    expect(at(1.401)[0]).toBeUndefined();
  });
  /** A wall in front of which the text is, with a back of any shape: `back` says how thick it is at a place. */
  function wall(back: (x: number, z: number) => number, n = 60, m = 30): TriMesh {
    const p: number[] = [], x: number[] = [], w = n + 1, all = w * (m + 1);
    for (const b of [0, 1]) for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const u = (40 * i) / n, z = (20 * j) / m; p.push(u, b ? back(u, z) : 0, z); }
    const quad = (a: number, b: number, c: number, d: number) => x.push(a, b, c, a, c, d);
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j * w + i; quad(a, a + 1, a + w + 1, a + w); quad(all + a, all + a + w, all + a + w + 1, all + a + 1); }
    for (let i = 0; i < n; i++) { quad(i, all + i, all + i + 1, i + 1); const a = m * w + i; quad(a, a + 1, all + a + 1, all + a); }
    for (let j = 0; j < m; j++) { const a = j * w; quad(a, a + w, all + a + w, all + a); const b = a + n; quad(b, all + b, all + b + w, b + w); }
    return { positions: Float32Array.from(p), indices: Uint32Array.from(x) };
  }
  it('measures what is left at the corners and edges of a letter, where a wall that tapers is thinnest', () => {
    // It gets 1.1 mm thinner for each mm; the least way through from the edge of the floor is square to the slope.
    const made = (left: number) => makeTexts(wall((x) => Math.max(0.3, 0.6 + left * Math.hypot(1, 1.1) + 1.1 * (23 - x)), 160), [text([20, 0, 10], [0, -1, 0], { regions: [{ outer: rect(-3, -3, 6, 6), holes: [] }], raised: false, depthMm: 0.6 })], sizes, engine);
    expect(problems(made(0.74))).toEqual(['thin']);
    expect(problems(made(0.79))).toEqual(['thin']);
    expect(problems(made(0.82))).not.toContain('thin');
  });
  // Found by the random walls, 2026-12-27: the edge of a finely meshed side, a few mm beside the text, was taken for a fold, and the text bent toward it.
  it('stays flat and as deep as asked on a finely meshed side, also a few mm from its edge', () => {
    const base = wall(() => 5);
    for (const raised of [true, false]) for (const z of [10, 14.5]) {
      const h = heights(makeTexts(base, [text([20, 0, z], [0, -1, 0], { raised })], sizes, engine), base, (p) => -p[1]);
      expect(h.corners).toBeGreaterThan(100);
      expect(Math.max(Math.abs(Math.abs(h.least) - 0.8), Math.abs(Math.abs(h.most) - 0.8))).toBeLessThan(0.005);
    }
  });
  it('sees a hollow that lies whole within a letter, and says when a thin rim stays beside one', () => {
    const hollow = joined([box(40, 10, 20), moved(box(0.4, 0.2, 0.4), [14.2, 0.2, 9.8])], true), sunken = (base: TriMesh, at: Vec3) => problems(makeTexts(base, [text(at, [0, -1, 0], { raised: false })], sizes, engine));
    expect(sunken(hollow, [20, 0, 10])).toEqual(['through']);
    expect(sunken(box(40, 10, 20), [36.1, 0, 10])).toEqual(['edge']); // 0.5 mm from the side of the box
    expect(sunken(box(40, 10, 20), [35.7, 0, 10])).toEqual([]);
  });
  it('random walls, flat, tapered and curved, text at any angle: no hole and no thin spot that is not said, and nothing crosses', () => {
    let seed = 7;
    const random = (a: number, b: number): number => { seed = (seed * 16807) % 2147483647; return a + ((b - a) * seed) / 2147483647; }, count = { made: 0, refused: 0, close: 0 }, tries = Number(process.env['TEXT_TRIES'] ?? 60);
    for (let go = 0; go < tries; go++) {
      const depthMm = random(0.2, 1.4), thick = go % 2 ? random(0.5, 3) : depthMm + random(0.7, 1.1), slope = go % 3 === 1 ? random(-0.15, 0.15) : 0, high = go % 3 === 2 ? random(0.1, 1) : 0, wave = random(4, 12), raised = go % 5 === 4, turnDeg = random(-180, 180), round = go % 4 > 1 ? (go % 4 === 2 ? 1 : -1) * random(9, 40) : 1e6;
      const flat = wall((x, z) => Math.max(0.25, thick + slope * (x - 20) + high * Math.sin(x / wave + z / 5))), half = flat.positions.length / 6;
      // Bent round an axis in front of the wall or behind it.
      const bend = ([u, y, z]: Vec3): Vec3 => { const a = (u - 20) / round; return [20 + (round - y) * Math.sin(a), round - (round - y) * Math.cos(a), z]; }, base: TriMesh = { positions: Float32Array.from(Array.from({ length: 2 * half }, (_, v) => bend([flat.positions[3 * v]!, flat.positions[3 * v + 1]!, flat.positions[3 * v + 2]!])).flat()), indices: flat.indices };
      const at: Vec3 = [random(17, 23), 0, random(9, 11)], a = (at[0] - 20) / round, made = makeTexts(base, [text(bend(at), [Math.sin(a), -Math.cos(a), 0], { raised, depthMm, turnDeg })], sizes, engine), all = withTexts(base, made), about = JSON.stringify({ go, thick, slope, high, depthMm, round, turnDeg, said: problems(made) });
      if (!made.faces.length) { count.refused++; expect(problems(made).length, about).toBeGreaterThan(0); expect(round > 1e5 && (raised || thick - Math.abs(slope) * 9 - high > depthMm / Math.cos(Math.atan(Math.abs(slope) + high / 4)) + 0.95), about).toBe(false); continue; }
      count.made++;
      sound(all);
      if (raised) continue;
      // Measured apart from the program: from every corner of the floors, and halfway along every edge, to the nearest place of the back.
      const tree = new TriTree(base.positions, base.indices), places = new Map<string, Vec3>();
      let least = Infinity;
      for (let i = 0; i < made.from.length; i++) if (made.text[i] === 0) { const q = [0, 1, 2].map((k): Vec3 => { const v = made.faces[3 * i + k]!; return [all.positions[3 * v]!, all.positions[3 * v + 1]!, all.positions[3 * v + 2]!]; }); for (const w of [...q, ...[0, 1, 2].map((k) => [0, 1, 2].map((d) => (q[k]![d]! + q[(k + 1) % 3]![d]!) / 2) as Vec3)]) places.set(w.join(), w); }
      for (const q of places.values()) tree.query(q[0] - 1, q[1] - 1, q[2] - 1, q[0] + 1, q[1] + 1, q[2] + 1, (t) => { const o = [0, 1, 2].map((k) => base.indices[3 * t + k]!); if (o.every((v) => v >= half)) least = Math.min(least, Math.sqrt(toTriangle(base.positions, 3 * o[0]!, 3 * o[1]!, 3 * o[2]!, ...q))); });
      if (least < 1) count.close++;
      expect(least, about).toBeGreaterThan(0.8 - 1e-3);
    }
    console.info(`${tries} random walls: ${JSON.stringify(count)}`);
    expect(count.made).toBeGreaterThan(tries / 5);
    expect(count.refused).toBeGreaterThan(tries / 5);
    expect(count.close).toBeGreaterThan(tries / 30);
  }, 180_000 * (Number(process.env['TEXT_TRIES'] ?? 60) / 60));
  // The third review, 2026-12-27: thin walls inside one text, corners that point at an edge, and touches smaller than rounding went by without a word.
  const two = (gap: number): TextOn['regions'] => [{ outer: rect(-3 - gap / 2, -2, 3, 4), holes: [] }, { outer: rect(gap / 2, -2, 3, 4), holes: [] }], fresh = (base: TriMesh, made: TextOnMade): number => { const all = withTexts(base, made); return crossings(all.positions, all.indices).length; };
  it('says when a thin wall is left between two sunken places of one text, and not what every letter has', () => {
    const said = (regions: TextOn['regions'], raised = false) => problems(makeTexts(box(40, 10, 20), [text([20, 0, 10], [0, -1, 0], { regions, raised, depthMm: 0.6 })], sizes, engine));
    for (const gap of [0.1, 0.3, 0.5, 0.79]) expect(said(two(gap)), String(gap)).toEqual(['between']);
    expect(said(two(0.81))).toEqual([]);
    expect(said(two(0.3), true)).toEqual([]); // a gap between raised letters is air
    // One outline that comes back beside itself, as in an "n", and a pin of 0.5 mm in the middle of an "o".
    const n = (gap: number): TextOn['regions'] => [{ outer: [[-2, -3], [-gap / 2, -3], [-gap / 2, 1], [gap / 2, 1], [gap / 2, -3], [2, -3], [2, 3], [-2, 3]], holes: [] }];
    expect(said(n(0.4))).toEqual(['between']);
    expect(said(n(0.9))).toEqual([]);
    expect(said([{ outer: circle(0, 0, 3), holes: [circle(0, 0, 0.25, 24, true)] }])).toEqual(['between']);
    expect(said([{ outer: circle(0, 0, 3), holes: [circle(0, 0, 0.5, 24, true)] }])).toEqual([]);
    // Every two sides of a triangle meet: the fourth review.
    const three = (across: number): TextOn['regions'] => [{ outer: rect(-3, -3, 6, 6), holes: [[[-across / 2, -across / 3], [0, across * 0.55], [across / 2, -across / 3]]] }];
    for (const across of [0.5, 0.7, 1.2]) expect(said(three(across)), String(across)).toEqual(['between']);
    expect(said(three(2))).toEqual([]); // a circle of 1.1 mm fits in
    // The tip of the skin inside a "v", pointed or round, gets thin in every letter of that kind.
    expect(said([{ outer: [[-2, 3], [-3.2, 3], [-0.6, -3], [0.6, -3], [3.2, 3], [2, 3], [0, -1.5]], holes: [] }])).toEqual([]);
    expect(said([{ outer: [[-2, 3], [-3.2, 3], [-0.6, -3], [0.6, -3], [3.2, 3], [2, 3], [0.15, -1.2], [0, -1.27], [-0.15, -1.2]], holes: [] }])).toEqual([]);
  });
  // The fourth review: a corner that moved parted two pairs and met a third, and that was called done.
  it('puts crossings by rounding right without making new ones, or says what is left', () => {
    let seed = 5, done = 0;
    const random = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, most = 2e-5;
    for (let go = 0; go < 400; go++) {
      // Flat triangles, some thousandths of a millimetre wide, all within a hair of one plane.
      const pos = new Float32Array(90), idx = Uint32Array.from({ length: 30 }, (_, i) => i);
      for (let v = 0; v < 30; v++) pos.set([30 + 0.01 * random(), 0.01 * random(), 1e-5 * random()], 3 * v);
      const before = pos.slice(), { left } = settle(pos, idx, (tree) => crossings(pos, idx, undefined, Infinity, tree), () => true, () => true, most);
      expect(left.length, `go ${go}`).toBe(crossings(pos, idx).length);
      if (!left.length) done++;
      if (!left.length) for (let i = 0; i < 90; i++) expect(Math.abs(pos[i]! - before[i]!)).toBeLessThan(most + 4e-6);
    }
    expect(done).toBeGreaterThan(20);
  });
  it('says when a corner of a sunken letter comes close to an edge of the model, whichever way its sides face', () => {
    const said = (rim: number) => problems(makeTexts(box(40, 10, 20), [text([35, 0, 10], [0, -1, 0], { regions: [{ outer: [[0, -3], [5 - rim, 0], [0, 3]], holes: [] }], raised: false, depthMm: 0.6 })], sizes, engine));
    for (const rim of [0.2, 0.5, 0.79]) expect(said(rim), String(rim)).toEqual(['edge']);
    expect(said(0.81)).toEqual([]);
  });
  it('lets no raised letter touch another body, by however little', () => {
    const made = (off: number) => { const base = joined([box(40, 10, 20), moved(box(4, 4, 4), [18, -off - 4, 8])]), m = makeTexts(base, [text([20, 0, 10], [0, -1, 0], { regions: [{ outer: rect(-3, -3, 6, 6), holes: [] }], depthMm: 0.6 })], sizes, engine); return [problems(m), fresh(base, m)] as const; };
    for (const off of [0.59998, 0.59999, 0.5999, 0.5]) { expect(made(off)[0], String(off)).toContain('hits'); expect(made(off)[1]).toBe(0); }
    expect(made(0.601)[0]).not.toContain('hits');
  });
  it('random neighbours: two sunken places in one text, corners beside edges, and a second body close by, each measured apart from the program', () => {
    let seed = 11;
    const random = (a: number, b: number): number => { seed = (seed * 16807) % 2147483647; return a + ((b - a) * seed) / 2147483647; }, tries = Number(process.env['TEXT_TRIES'] ?? 60), count = { between: 0, edge: 0, hits: 0, free: 0 };
    type P2 = [number, number];
    const turned = (r: P2[], a: number, [x, y]: P2): P2[] => r.map(([u, v]) => [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)]), toLine = ([x, y]: P2, [a, b]: P2, [c, d]: P2): number => { const k = Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))); return Math.hypot(x - a - k * (c - a), y - b - k * (d - b)); };
    const apart = (a: P2[], b: P2[]): number => Math.min(...[[a, b], [b, a]].flatMap(([p, q]) => p!.flatMap((v) => q!.map((w, i) => toLine(v, w, q![(i + 1) % q!.length]!)))));
    const shape = (): P2[] => (random(0, 1) < 0.5 ? rect(-1.5, -1, 3, 2) : [[-1.4, -1.2], [1.8, 0], [-1.4, 1.2]]);
    for (let go = 0; go < tries; go++) {
      const depthMm = random(0.3, 1.2), about = `go ${go}`;
      if (go % 3 === 2) {
        const off = depthMm + (go % 2 ? random(-3e-5, 3e-5) : random(-0.3, 0.3)), base = joined([box(40, 10, 20), moved(box(4, 4, 4), [18 + random(-1, 1), -off - 4, 8])]), m = makeTexts(base, [text([20, 0, 10], [0, -1, 0], { regions: [{ outer: turned(shape(), random(0, 6), [0, 0]), holes: [] }], depthMm })], sizes, engine);
        expect(fresh(base, m), about).toBe(0);
        if (off < depthMm - 1e-6) { expect(problems(m), about).toContain('hits'); count.hits++; } else if (off > depthMm + 1e-5) { expect(problems(m), about).not.toContain('hits'); count.free++; }
        continue;
      }
      // Beside each other in the middle, or one of them close to the right side of the box.
      const a = turned(shape(), random(0, 6), [0, 0]), b = turned(shape(), random(0, 6), [random(2, 4), random(-2, 2)]), gap = apart(a, b), right = Math.max(...a.map((p) => p[0])), rim = go % 3 ? random(0.1, 1.5) : 9;
      if (go % 3 === 0 && (gap < 0.05 || a.some((p) => toLine(p, b[0]!, b[1]!) < 0.05) || inside(a, b) || inside(b, a))) continue;
      const m = makeTexts(box(40, 10, 20), [text([go % 3 ? 40 - rim - right : 20, 0, 10], [0, -1, 0], { regions: go % 3 ? [{ outer: a, holes: [] }] : [{ outer: a, holes: [] }, { outer: b, holes: [] }], raised: false, depthMm })], sizes, engine), least = go % 3 ? rim : gap, name = go % 3 ? 'edge' : 'between';
      expect(fresh(box(40, 10, 20), m), about).toBe(0);
      if (least < 0.798) { expect(problems(m), `${about} ${least}`).toContain(name); count[name]++; } else if (least > 0.802) { expect(problems(m), `${about} ${least}`).toEqual([]); count.free++; }
    }
    console.info(`${tries} random neighbours: ${JSON.stringify(count)}`);
    for (const k of ['between', 'edge', 'hits', 'free'] as const) expect(count[k], k).toBeGreaterThan(tries / 30);
  }, 180_000 * (Number(process.env['TEXT_TRIES'] ?? 60) / 60));
  it('is refused where a raised letter runs into something in front of the surface', () => {
    // An arm of 2 x 2 mm in front of the wall, held at the top, 0.3 mm or 1 mm away from it.
    const arm = (off: number) => joined([box(40, 10, 20), moved(box(2, 2, 14), [19, -off - 2, 9]), moved(box(2, 4 + off, 3), [19, -off - 2, 19])]);
    const made = (off: number) => makeTexts(arm(off), [text([20, 0, 8], [0, -1, 0], { regions: [{ outer: rect(-8, -4, 16, 8), holes: [] }], depthMm: 0.6 })], sizes);
    expect(problems(made(0.3))).toEqual(['hits']);
    expect(made(0.3).faces).toHaveLength(0);
    expect(problems(made(1.5))).toEqual([]);
  });

  it('says that a drawing out of all proportion has no room, before it makes anything as large as that', () => {
    const base = sphere(15, 96), wide = [{ outer: rect(-20000, -20000, 40000, 40000), holes: [] }];
    const from = performance.now(), made = makeTexts(base, [text([0, -15, 0], [0, -1, 0], { regions: wide, letterMm: 2 })], sizes);
    expect(problems(made)).toEqual(['no-room']);
    expect(performance.now() - from).toBeLessThan(5000);
  });

  it('knows the text under the pointer', () => {
    const s = textSurface(box(60, 10, 20)), two = [text([15, 0, 10], [0, -1, 0]), text([45, 0, 10], [0, -1, 0])];
    expect(textAt(s, two, [12, -0.8, 10], sizes)).toBe(0);
    expect(textAt(s, two, [44, 0, 11], sizes)).toBe(1);
    expect(textAt(s, two, [30, 0, 10], sizes)).toBe(-1);
  });

  it('makes a text on a model of a million triangles in seconds, and the finished shape is sound', () => {
    const base = sphere(60, 512), n: Vec3 = [0.6, -0.64, 0.48], t = text([60 * n[0], 60 * n[1], 60 * n[2]], n);
    expect(base.indices.length / 3).toBeGreaterThan(1_000_000);
    let from = performance.now();
    const s = textSurface(base), ready = performance.now() - from, quick: number[] = [], cpu: number[] = [];
    let shown = showText(s, t, { ...sizes, rounds: D.map.quickRounds });
    for (let i = 0; i < 12; i++) { from = performance.now(); const at = process.threadCpuUsage(); shown = showText(s, t, { ...sizes, rounds: D.map.quickRounds }); quick.push(performance.now() - from); const c = process.threadCpuUsage(at); cpu.push((c.user + c.system) / 1000); }
    cpu.sort((a, b) => a - b);
    from = performance.now();
    const made = makeTexts(s, [t], sizes), took = performance.now() - from, all = withTexts(base, made), h = heights(made, base, (p) => Math.hypot(...p) - 60);
    console.info(`1M triangles: ready ${ready.toFixed(0)} ms, shown ${Math.min(...quick).toFixed(0)} to ${Math.max(...quick).toFixed(0)} ms (${cpu[6]!.toFixed(0)} ms of work), made ${took.toFixed(0)} ms`);
    expect(shown.indices.length).toBeGreaterThan(300);
    expect(shown.frame.length).toBeGreaterThan(60);
    expect(problems(made)).toEqual([]);
    expect(h.least).toBeGreaterThan(0.77);
    expect(h.most).toBeLessThan(0.825);
    // Only the new triangles can have changed anything; the ball itself is checked elsewhere.
    const gone = new Set(made.drop), fresh = (q: number): boolean => gone.has(q) || q >= base.indices.length / 3, health = checkMesh(engine, all, fresh);
    expect(health.issues).toEqual([]);
    // The preview has 0.2 s. The middle one of twelve, by the time the processor worked on it: other programs share the test machine.
    expect(cpu[6]).toBeLessThan(200);
    expect(took).toBeLessThan(10_000);
  });
});
