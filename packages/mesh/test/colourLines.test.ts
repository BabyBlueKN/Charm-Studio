/** The lines between two colours inside a part (CX-61), on balls painted triangle by triangle. */
import { splitterDefaults } from '@charm-studio/defaults';
import { beforeAll, describe, expect, it } from 'vitest';
import { checkMesh, colourLines, connect, foldShadows, groovesOf, healPaint, likeOf, liesUpon, loadEngine, takenSkin, triangleArea, TriTree, unevenColours, volume, type ColourLines, type Engine, type TriMesh, type Vec3 } from '../src/index';
import { onlyMark, paintOnly } from '../src/onlyThese';
import { neighboursOf } from '../src/regions';
import { slab, sphere } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

type Local = TriMesh & { source: Int32Array };
type Rgb = [number, number, number];
const D = splitterDefaults.colourLines, R = 20, ORANGE: Rgb = [220, 110, 40], BLACK: Rgb = [15, 15, 18], WHITE: Rgb = [245, 245, 245], GREY: Rgb = [130, 130, 131], BLUE: Rgb = [40, 90, 200];
const middle = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
/** Across the rows of the ball, so that every edge is all teeth. */
const AXIS: Vec3 = [Math.sqrt(1 - 0.36 - 0.25), 0.6, 0.5], turnOf = (c: Vec3): number => Math.acos((c[0] * AXIS[0] + c[1] * AXIS[1] + c[2] * AXIS[2]) / Math.hypot(...c));
const painted = (mesh: Local, colour: (c: Vec3) => Rgb): Uint8Array => Uint8Array.from({ length: mesh.source.length }, (_, t) => t).reduce((out, _, t) => (out.set(colour(middle(mesh, t)), 3 * t), out), new Uint8Array(3 * mesh.source.length));
const shown = (mesh: Local, rgb: Uint8Array, t: number): string => { const s = Math.max(mesh.source[t]!, likeOf(mesh.source[t]!)); return [...rgb.subarray(3 * s, 3 * s + 3)].join(); };
/** How much skin has a colour, and the points where it ends. */
function patch(mesh: Local, rgb: Uint8Array, colour: Rgb): { mm2: number; edge: Vec3[] } {
  const near = neighboursOf(mesh.indices, mesh.positions.length / 3), is = colour.join(), edge: Vec3[] = [];
  let mm2 = 0;
  for (let t = 0; t < mesh.source.length; t++) if (shown(mesh, rgb, t) === is) {
    mm2 += triangleArea(mesh.positions, mesh.indices, t);
    for (let k = 0; k < 3; k++) if (shown(mesh, rgb, near[3 * t + k]!) !== is) { const v = 3 * mesh.indices[3 * t + k]!; edge.push([mesh.positions[v]!, mesh.positions[v + 1]!, mesh.positions[v + 2]!]); }
  }
  return { mm2, edge };
}
const spread = (edge: Vec3[]): number => { const d = edge.map((q) => R * turnOf(q)); return Math.max(...d) - Math.min(...d); };
const lines = (mesh: Local, rgb: Uint8Array, mixed: Uint8Array | null = null): ColourLines | null => colourLines(mesh, rgb, mixed, splitterDefaults.filaments.most, D);
const ball = connect(sphere(R, 72));

describe('lines where two colours meet inside a part', () => {
  it('makes a jagged border one even line, and leaves the shape as it was', () => {
    const rgb = painted(ball, (c) => (turnOf(c) < 0.5 ? BLACK : ORANGE)), was = patch(ball, rgb, BLACK), made = lines(ball, rgb)!, now = patch(made.mesh, rgb, BLACK);
    expect(spread(was.edge)).toBeGreaterThan(0.9);
    expect(spread(now.edge)).toBeLessThan(0.45);
    expect(now.mm2 / was.mm2).toBeCloseTo(1, 1);
    expect(made).toMatchObject({ lines: 1, specks: 0 });
    expect(made.places).toHaveLength(1);
    expect(checkMesh(engine, made.mesh).ready).toBe(true);
    expect(volume(made.mesh)).toBeCloseTo(volume(ball), 1);
    // Every triangle lies on or looks like one of the original.
    expect([...made.mesh.source].every((s) => Math.max(s, likeOf(s)) >= 0 && Math.max(s, likeOf(s)) < ball.source.length)).toBe(true);
  });

  it('leaves no splinters beside the line: what it made is about as coarse as what was there', () => {
    const rgb = painted(ball, (c) => (turnOf(c) < 0.5 ? BLACK : ORANGE)), { mesh } = lines(ball, rgb)!, { positions: p, indices: x } = mesh;
    let short = Infinity, low = Infinity;
    for (let t = 0; t < mesh.source.length; t++) {
      const sides = [0, 1, 2].map((k) => { const [a, b] = [3 * x[3 * t + k]!, 3 * x[3 * t + ((k + 1) % 3)]!]; return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!); });
      short = Math.min(short, ...sides);
      low = Math.min(low, (2 * triangleArea(p, x, t)) / Math.max(...sides));
    }
    // Without it: 0.007 and 0.0055. A side that cannot go without folding the surface stays, so not all of them reach the size asked for.
    expect(short).toBeGreaterThan(D.splinterMm / 2);
    expect(low).toBeGreaterThan(D.splinterMm / 3);
  });

  it('still knows which triangle of the model as it was opened each one lies on', () => {
    const rgb = painted(ball, (c) => (turnOf(c) < 0.5 ? BLACK : ORANGE)), { mesh } = lines(ball, rgb)!, on = liesUpon(mesh, ball);
    let changed = 0;
    on.forEach((s, t) => {
      expect(s).toBeGreaterThanOrEqual(0);
      expect(Math.hypot(...middle(mesh, t).map((v, k) => v - middle(ball, s)[k]!))).toBeLessThan(1.5);
      if (rgb[3 * s] !== rgb[3 * Math.max(mesh.source[t]!, likeOf(mesh.source[t]!))]) changed++;
    });
    // Along the teeth it looks like the other side now, and the plan of the parts still sees what was there.
    expect(changed).toBeGreaterThan(0);
  });

  it('finds nothing to do on what it made, on one colour, and on a ball without colours that differ', () => {
    const rgb = painted(ball, (c) => (turnOf(c) < 0.5 ? BLACK : ORANGE));
    expect(lines(lines(ball, rgb)!.mesh, rgb)).toBeNull();
    expect(lines(ball, painted(ball, () => ORANGE))).toBeNull();
    expect(lines(ball, painted(ball, (c) => (c[2] > 0 ? ORANGE : [200, 100, 38])))).toBeNull();
  });

  it('keeps an eye: a highlight in a pupil in an iris, each with its size and all of them even', () => {
    const rgb = painted(ball, (c) => { const d = R * turnOf(c); return d < 1.6 ? WHITE : d < 5 ? BLACK : d < 8 ? BLUE : ORANGE; }), made = lines(ball, rgb)!;
    for (const colour of [WHITE, BLACK, BLUE, ORANGE]) {
      const was = patch(ball, rgb, colour).mm2, now = patch(made.mesh, rgb, colour).mm2;
      expect(now / was, colour.join()).toBeGreaterThan(0.85);
      expect(now / was, colour.join()).toBeLessThan(1.15);
    }
    expect(spread(patch(made.mesh, rgb, WHITE).edge)).toBeLessThan(0.75 * spread(patch(ball, rgb, WHITE).edge));
    expect(made.lines).toBe(3);
    expect(checkMesh(engine, made.mesh).ready).toBe(true);
  });

  it('keeps the corners of a square and a thin stripe', () => {
    const u: Vec3 = [Math.SQRT1_2, -Math.SQRT1_2, 0], across = (c: Vec3): [number, number] => [c[0] * u[0] + c[1] * u[1], c[2]], front = (c: Vec3): boolean => c[0] + c[1] > 0;
    const square = painted(ball, (c) => (front(c) && across(c).every((v) => Math.abs(v) < 7) ? BLACK : ORANGE)), a = lines(ball, square)!, edge = patch(a.mesh, square, BLACK).edge;
    for (const [x, y] of [[7, 7], [7, -7], [-7, 7], [-7, -7]]) expect(Math.min(...edge.map((q) => { const [v, w] = across(q); return Math.hypot(v - x!, w - y!); }))).toBeLessThan(1.4);
    const stripe = painted(ball, (c) => (Math.abs(R * turnOf(c) - 12) < 0.7 ? BLACK : ORANGE)), was = patch(ball, stripe, BLACK).mm2, now = patch(lines(ball, stripe)?.mesh ?? ball, stripe, BLACK).mm2;
    expect(now / was).toBeGreaterThan(0.85);
    expect(now / was).toBeLessThan(1.15);
  });

  it.each(['does not let the shade of a claw run over the sharp edge onto the sole under it', 'keeps the shade of the sole beside a claw that lies flush with it'])('%s', (name) => {
    const flush = name.startsWith('keeps');
    // The front (y = 0) and the bottom (z = 0) of a block, each half claw or sole and half skin. Both are one grey, the sole darker; beside the skin its triangles are blurred.
    const N = 40, S = 20, at = new Map<string, number>(), pos: number[] = [], idx: number[] = [], id = (q: number[]): number => { const k = q.join(); if (!at.has(k)) { at.set(k, pos.length / 3); pos.push(...q.map((v) => (v * S) / N)); } return at.get(k)!; };
    for (const axis of [0, 1, 2]) for (const side of [0, N]) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const on = (a: number, b: number): number => { const q = [0, 0, 0]; q[axis] = side; q[(axis + 1) % 3] = a; q[(axis + 2) % 3] = b; return id(q); }, [a, b, c, d] = [on(i, j), on(i + 1, j), on(i + 1, j + 1), on(i, j + 1)];
      idx.push(...(side ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
    }
    const block = connect({ positions: Float32Array.from(pos), indices: Uint32Array.from(idx) }), CLAW: Rgb = [174, 170, 165], SOLE: Rgb = [138, 134, 129], sole = (c: Vec3): boolean => c[2] < 0.01 && c[0] < S / 2;
    const rgb = painted(block, (c) => (sole(c) && !(flush && c[1] < 4) ? SOLE : c[0] < S / 2 ? CLAW : ORANGE)), mixed = Uint8Array.from({ length: block.source.length }, (_, t) => { const c = middle(block, t); return Number(sole(c) && c[0] > S / 2 - 1); });
    const made = lines(block, rgb, mixed)!;
    expect(checkMesh(engine, made.mesh).ready).toBe(true);
    for (let t = 0; t < made.mesh.source.length; t++) if (middle(made.mesh, t)[2] < 0.01 && (!flush || middle(made.mesh, t)[1] > 4)) expect(shown(made.mesh, rgb, t)).not.toBe(CLAW.join());
    const beside = made.mesh.source.filter((s) => s < -1).length;
    expect(beside).toBeGreaterThan(0);
  });

  it('shares a rim that is a blend of its two sides between them, and gives a speck what is around it', () => {
    // Triangles on the line have the mean of black and white, and several colours each.
    const blend = (c: Vec3): boolean => Math.abs(R * turnOf(c) - 8) < 0.45, speck = turnOf(middle(ball, 9000));
    const rgb = painted(ball, (c) => (blend(c) ? GREY : turnOf(c) === speck ? BLUE : R * turnOf(c) < 8 ? BLACK : WHITE)), mixed = Uint8Array.from({ length: ball.source.length }, (_, t) => Number(blend(middle(ball, t))));
    expect(patch(ball, rgb, GREY).mm2).toBeGreaterThan(20);
    const made = lines(ball, rgb, mixed)!;
    expect(patch(made.mesh, rgb, GREY).mm2).toBe(0);
    expect(patch(made.mesh, rgb, BLUE).mm2).toBe(0);
    expect(made.specks).toBeGreaterThan(0);
    expect(spread(patch(made.mesh, rgb, BLACK).edge)).toBeLessThan(0.6);
    // A grey ring that is wide enough to be meant stays, and so does a thin one of one colour between two sides of the same.
    const ring = painted(ball, (c) => { const d = R * turnOf(c); return d < 6 ? BLACK : d < 9 ? GREY : WHITE; });
    expect(patch(lines(ball, ring)!.mesh, ring, GREY).mm2 / patch(ball, ring, GREY).mm2).toBeCloseTo(1, 1);
  });

  it('leaves the edge of a face made by a cut alone', () => {
    const cut: Local = { ...ball, source: Int32Array.from(ball.source, (s, t) => (middle(ball, t)[2] < -10 ? -1 : s)) }, rgb = painted(ball, (c) => (turnOf(c) < 0.5 ? BLACK : ORANGE)), made = lines(cut, rgb)!;
    const count = (m: Local): number => m.source.filter((s) => s === -1).length;
    expect(count(made.mesh)).toBe(count(cut));
    expect(made.lines).toBe(1);
  });
});

/** A sheet 24 by 24 mm and 6 mm thick with a groove across its top at x = 12, painted as `colour` says. */
function sheet(colour: (c: Vec3) => Rgb, deep: (x: number, y: number) => number): { mesh: Local; rgb: Uint8Array } {
  const mesh = connect(slab(deep));
  return { mesh, rgb: painted(mesh, colour) };
}
describe('shadow painted into the folds of one colour (CX-85)', () => {
  const YELLOW: Rgb = [254, 208, 88], SHADE: Rgb = [150, 107, 22], RED: Rgb = [225, 30, 40], DARK: Rgb = [120, 12, 20], most = splitterDefaults.filaments.most;
  const fold = (x: number): number => 0.5 * Math.exp(-(((x - 12) / 0.45) ** 2)), flat = (): number => 0;
  /** From `line` in the middle to `on`, all the way over 0.7 mm. */
  const fading = (line: Rgb, on: Rgb, d: number): Rgb => line.map((v, k) => Math.round(v + Math.min(1, Math.max(0, d - 0.1) / 0.6) * (on[k]! - v))) as Rgb;
  /** Such a line along the fold, on a sheet with blue sides. */
  const soft = (line: Rgb, on: Rgb, deep: (x: number, y: number) => number = fold, beyond = on): { mesh: Local; rgb: Uint8Array } => sheet((c) => (c[2] < 5 ? BLUE : fading(line, c[0] < 12 ? on : beyond, Math.abs(c[0] - 12))), deep);
  /** How much of the top is as dark as the middle of such a line, half of the way at least. */
  const dark = ({ mesh, rgb }: { mesh: Local; rgb: Uint8Array }, line: Rgb, on: Rgb, now: Local = mesh): number => {
    const way = line.map((v, k) => v - on[k]!), l = way.reduce((s, v) => s + v * v, 0);
    let mm2 = 0;
    for (let t = 0; t < now.source.length; t++) { const s = Math.max(now.source[t]!, likeOf(now.source[t]!)), share = way.reduce((q, v, k) => q + v * (rgb[3 * s + k]! - on[k]!), 0) / l; if (share > 0.5 && share < 1.5 && Math.abs(rgb[3 * s + 2]! - on[2]! - share * way[2]!) < 20) mm2 += triangleArea(now.positions, now.indices, t); }
    return mm2;
  };

  it('takes the colour round it where it fades out, says so, and the shape stays', () => {
    const s = soft(SHADE, YELLOW), made = lines(s.mesh, s.rgb)!, found = unevenColours(s.mesh, s.rgb, null, most, D);
    expect(dark(s, SHADE, YELLOW)).toBeGreaterThan(15);
    expect(dark(s, SHADE, YELLOW, made.mesh)).toBeLessThan(1);
    expect(volume(made.mesh)).toBeCloseTo(volume(s.mesh), 1);
    expect([found.shadows, made.shadows.length]).toEqual([1, 1]);
    expect(found.places.some((q) => Math.abs(q[0] - 12) < 0.5 && q[2] > 5)).toBe(true);
  });

  it('what was taken is known by its place, and can be put back', () => {
    const s = soft(SHADE, YELLOW), made = lines(s.mesh, s.rgb)!, [one] = made.shadows, skin = takenSkin(made.mesh, s.mesh, new TriTree(s.mesh.positions, s.mesh.indices), one!), was = dark(s, SHADE, YELLOW);
    const back = paintOnly(made.mesh, onlyMark(made.mesh, skin, one!.like));
    expect(back.ok).toBe(true);
    if (back.ok) expect(dark(s, SHADE, YELLOW, back.mesh) / was).toBeGreaterThan(0.95);
    // Once it is back, there is nothing left to put back.
    if (back.ok) expect(takenSkin(back.mesh, s.mesh, new TriTree(s.mesh.positions, s.mesh.indices), one!)).toHaveLength(0);
  });

  // Of the review of 2026-12-29: each is as dark as a shadow, of the hue round it, and in or beside a fold; and each is paint.
  const round = (c: Vec3): number => Math.hypot(c[0] - 12, c[1] - 12), near = (x: number, y: number): number => Math.hypot(x - 12, y - 12), stripe = (c: Vec3): boolean => Math.abs(c[0] - 12) < 0.46;
  const real: [string, Rgb, Rgb, (x: number, y: number) => number, (c: Vec3) => boolean, number?][] = [
    ['a brown button that stands out of yellow', SHADE, YELLOW, (x, y) => (near(x, y) < 1.2 ? -0.6 : 0), (c) => round(c) < 1.25, /* It lies in no fold, so there is nothing to ask. */ 0],
    ['a brown button in a dent', SHADE, YELLOW, (x, y) => (near(x, y) < 1.2 ? 0.3 : 0), (c) => round(c) < 1.2],
    ['a brown belt or seam in a groove', SHADE, YELLOW, fold, stripe],
    ['a dark stripe that crosses one dent', [140, 62, 18], [230, 120, 40], (x, y) => (near(x, y) < 0.8 ? 0.2 : 0), stripe],
    ['a dark red line in a shallow groove', DARK, RED, (x) => 0.06 * fold(x), stripe],
  ];
  it.each(real)('%s stays, and in a fold it is offered with what it would become', (_, small, on, deep, inside, offers = 1) => {
    const s = sheet((c) => (c[2] < 5 ? BLUE : inside(c) ? small : on), deep), was = patch(s.mesh, s.rgb, small).mm2, made = colourLines(s.mesh, s.rgb, null, most, D), now = made?.mesh ?? s.mesh;
    expect(patch(now, s.rgb, small).mm2 / was).toBeGreaterThan(0.95);
    expect(made?.shadows ?? []).toEqual([]);
    const paint = healPaint(s.mesh, { rgb: s.rgb, mixed: null }, { mostColours: most, lines: D }), offered = foldShadows(now, paint, groovesOf(now, splitterDefaults.faults), D.shadows, splitterDefaults.faults.fix, 1, 12);
    expect(offered.length).toBe(offers);
    for (const { to } of offered) expect(to.every((v, k) => Math.abs(v - on[k]!) < 3)).toBe(true);
  });

  it('nor is a round one that fades out, or a soft line that lies in a fold for a part of its length only', () => {
    const spot = sheet((c) => (c[2] < 5 ? BLUE : fading(SHADE, YELLOW, round(c) - 0.4)), (x, y) => (near(x, y) < 1.6 ? 0.3 : 0)), part = soft(SHADE, YELLOW, (x, y) => (Math.abs(y - 12) < 3 ? fold(x) : 0));
    for (const s of [spot, part]) {
      const made = colourLines(s.mesh, s.rgb, null, most, D);
      expect(made?.shadows ?? []).toEqual([]);
      expect(dark(s, SHADE, YELLOW, made?.mesh) / dark(s, SHADE, YELLOW)).toBeGreaterThan(0.8);
    }
  });

  it.each<[string, Rgb, Rgb, (() => number) | undefined, Rgb | undefined]>([
    ['a soft darker stripe painted on flat skin', SHADE, YELLOW, flat, undefined],
    ['a soft black line in a fold', BLACK, YELLOW, undefined, undefined],
    ['a soft line of another hue in a fold', [160, 30, 40], YELLOW, undefined, undefined],
    ['a soft brown line on pale skin, such as a smile', [104, 48, 26], [254, 206, 188], undefined, undefined],
    ['a soft line between two colours', SHADE, YELLOW, undefined, WHITE],
  ])('%s is no shadow', (_, line, on, deep, beyond) => {
    const s = soft(line, on, deep, beyond);
    expect(colourLines(s.mesh, s.rgb, null, most, D)?.shadows ?? []).toEqual([]);
  });

  it('nothing in protected skin, and a step from before it comes out as it was', () => {
    const s = soft(SHADE, YELLOW), { shadows: _, ...before } = D, was = dark(s, SHADE, YELLOW);
    expect(dark(s, SHADE, YELLOW, colourLines(s.mesh, s.rgb, null, most, before)?.mesh) / was).toBeGreaterThan(0.8);
    const held = colourLines(s.mesh, s.rgb, null, most, D, null, (m) => new Uint8Array(m.source.length).fill(1));
    expect(dark(s, SHADE, YELLOW, held?.mesh) / was).toBeGreaterThan(0.8);
  });
});
describe('what is right stays right (CX-85)', () => {
  const YELLOW: Rgb = [245, 198, 95], TAN: Rgb = [250, 200, 190], BROWN: Rgb = [120, 82, 25], RED: Rgb = [225, 20, 35], most = splitterDefaults.filaments.most;
  const mm2 = (mesh: Local, rgb: Uint8Array, is: Rgb): number => patch(mesh, rgb, is).mm2;

  it('a brown brow that touches yellow hair, and counts as that, is not cut off along the groove beside the hair', () => {
    const groove = (x: number): number => 0.5 * Math.exp(-(((x - 12) / 0.45) ** 2)), s = sheet((c) => (c[2] < 5 ? BLUE : c[0] < 12 ? YELLOW : c[0] < 13.4 && Math.abs(c[1] - 12) < 2.6 ? BROWN : TAN), groove), { ownShade: _, ...before } = D;
    // Three colours: brown is a shade of yellow then.
    const [now, old] = [D, before].map((z) => mm2(colourLines(s.mesh, s.rgb, null, 3, z)?.mesh ?? s.mesh, s.rgb, BROWN) / mm2(s.mesh, s.rgb, BROWN));
    expect(old).toBeLessThan(0.3);
    expect(now).toBeGreaterThan(0.8);
  });

  it('a drop painted across a dent does not lose its tip to it, and a round button goes into the groove round it', () => {
    const dent = (x: number, y: number): number => (Math.abs(x - 12) < 5 ? 0.5 * Math.exp(-(((y - 9.1) / 0.45) ** 2)) : 0), drop = (c: Vec3): Rgb => (c[2] < 5 ? BLUE : ((c[0] - 12) / 4.5) ** 2 + ((c[1] - 12) / 3.8) ** 2 < 1 ? RED : TAN), s = sheet(drop, dent), { wholeMm2: _, ...grooves } = D.grooves;
    const [now, old] = [D, { ...D, grooves }].map((z) => mm2(colourLines(s.mesh, s.rgb, null, most, z)?.mesh ?? s.mesh, s.rgb, RED) / mm2(s.mesh, s.rgb, RED));
    expect(old).toBeLessThan(0.97);
    expect(now).toBeGreaterThan(0.98);
    const round = (x: number, y: number): number => 0.5 * Math.exp(-(((Math.hypot(x - 12, y - 12) - 4) / 0.45) ** 2)), button = sheet((c) => (c[2] < 5 ? BLUE : Math.hypot(c[0] - 12, c[1] - 12) < 3.3 ? RED : TAN), round);
    expect(mm2(lines(button.mesh, button.rgb)!.mesh, button.rgb, RED)).toBeGreaterThan(1.25 * mm2(button.mesh, button.rgb, RED));
  });

});

describe('lines brought into the groove beside them (CX-80)', () => {
  const groove = (x: number): number => 0.5 * Math.exp(-(((x - 12) / 0.45) ** 2)), PINK: Rgb = [250, 193, 206], PURPLE: Rgb = [189, 120, 195];
  /** Two colours on the top, and one on all other faces. */
  const wavy = (c: Vec3): Rgb => (c[2] < 5 ? ORANGE : c[0] < 11.1 + 0.2 * Math.sin(2 * c[1]) ? PINK : PURPLE);
  /** How far the line on the top lies from the bottom of the groove, away from the two ends of it. */
  const offs = (mesh: Local, rgb: Uint8Array, colour: Rgb): number[] => patch(mesh, rgb, colour).edge.filter((q) => q[2] > 5 && q[1] > 3 && q[1] < 21 && Math.abs(q[0] - 12) < 3).map((q) => Math.abs(q[0] - 12));
  it('a colour that stops short of its groove goes up to it, straight', () => {
    const { mesh, rgb } = sheet(wavy, groove), made = lines(mesh, rgb)!;
    expect(Math.max(...offs(mesh, rgb, PINK))).toBeGreaterThan(0.9);
    expect(Math.max(...offs(made.mesh, rgb, PINK))).toBeLessThan(0.3);
    expect(made.toGrooves).toBeGreaterThan(0);
    expect(checkMesh(engine, made.mesh).ready).toBe(true);
  });
  it('stays on flat skin, beside an eye, and in a step from before', () => {
    const flat = sheet(wavy, () => 0), eye = sheet((c) => (c[0] < 11.1 ? PINK : c[0] > 13 ? BLACK : PURPLE), groove), old = sheet(wavy, groove), { grooves: _g, softMm: _s, hueOff: _h, ...before } = D;
    expect(lines(flat.mesh, flat.rgb)!.toGrooves).toBe(0);
    expect(lines(eye.mesh, eye.rgb)?.toGrooves ?? 0).toBe(0);
    expect(colourLines(old.mesh, old.rgb, null, splitterDefaults.filaments.most, before)!.toGrooves).toBe(0);
  });
  it('a stripe that lies over a groove stays, and so does a rim beside a third colour', () => {
    const over = sheet((c) => (Math.abs(c[0] - 12) < 1.1 ? PURPLE : PINK), groove), rim = sheet((c) => (c[0] < 12 ? ORANGE : c[0] < 12.9 ? BLUE : PINK), groove);
    for (const [s, colour] of [[over, PURPLE], [rim, BLUE]] as const) expect(patch(lines(s.mesh, s.rgb)?.mesh ?? s.mesh, s.rgb, colour).mm2 / patch(s.mesh, s.rgb, colour).mm2).toBeGreaterThan(0.85);
  });
  it.each([0.6, 1, 1.6, 2.4])('leaves no wedge where a short stretch of %f mm of the edge goes along another colour: a skirt on a shoe of several shades', (long) => {
    const { mesh, rgb } = sheet((c) => (c[2] < 5 ? BLUE : c[0] < 12.9 + 0.1 * Math.sin(2 * c[1]) ? PINK : c[1] < 10 ? PURPLE : c[1] < 10 + long ? ORANGE : WHITE), groove), made = lines(mesh, rgb)!;
    expect(Math.max(...offs(mesh, rgb, PINK))).toBeGreaterThan(0.8);
    expect(Math.max(...offs(made.mesh, rgb, PINK))).toBeLessThan(0.45);
    expect(checkMesh(engine, made.mesh).ready).toBe(true);
  });
  it.each([3, 4])('an edge along two colours leaves the skin alone where its groove has ended, for %f mm: the edge of a dress beside a strap', (long) => {
    // The groove goes as far as y = 16. Beyond it the edge goes round a bow of skin, which a shorter line would take away.
    const bow = (y: number): number => (y > 16 && y < 16 + long ? 1.3 * Math.sin((Math.PI * (y - 16)) / long) : 0), s = sheet((c) => (c[2] < 5 ? BLUE : c[0] < 12.9 + bow(c[1]) ? PINK : c[1] < 14 ? PURPLE : ORANGE), (x, y) => (y < 16 ? groove(x) : 0)), made = lines(s.mesh, s.rgb)!;
    const area = (mesh: Local): number => mesh.source.reduce((q, _, t) => { const m = middle(mesh, t); return q + (m[2] > 5 && m[0] > 12.9 && m[1] > 16.3 && m[1] < 15.7 + long && shown(mesh, s.rgb, t) === PINK.join() ? triangleArea(mesh.positions, mesh.indices, t) : 0); }, 0);
    expect(made.toGrooves).toBeGreaterThan(0);
    expect(area(made.mesh) / area(s.mesh)).toBeGreaterThan(0.75);
  });
  it.each([[1.5, 'inside', 1], [2.5, 'inside', 1], [3.5, 'inside', 1], [2.5, 'inside', 0.6], [1.5, 'outside', 0.9], [2.5, 'outside', 0.9]])('a stripe of %f mm keeps its width where only one of its edges has a groove %s it, %f mm off (review of CX-80)', (wide, where, off) => {
    // Its one edge lies so far from the groove at 12, the other on flat skin.
    const from = where === 'inside' ? 12 - off : 12 + off;
    // With one colour on both sides of it, with two, and the same seen from the other side.
    for (const beyond of [PINK, ORANGE]) for (const at of [(x: number): number => x, (x: number): number => 24 - x]) {
      const s = sheet((c) => (c[2] < 5 ? BLUE : at(c[0]) < from ? PINK : at(c[0]) < from + wide ? PURPLE : beyond), groove), was = patch(s.mesh, s.rgb, PURPLE).mm2, now = patch(lines(s.mesh, s.rgb)?.mesh ?? s.mesh, s.rgb, PURPLE).mm2;
      expect(now / was).toBeGreaterThan(0.85);
      expect(now / was).toBeLessThan(1.15);
    }
  });
  it('a stripe between two grooves is brought into both, and one that lies in one of them already into the other', () => {
    const two = (x: number): number => groove(x + 1.5) + groove(x - 1.5);
    for (const [a, b] of [[-0.8, 0.8], [0.8, -0.8], [0, 0.8]] as const) {
      const { mesh, rgb } = sheet((c) => (c[2] < 5 ? BLUE : c[0] < 10.5 + a ? PINK : c[0] < 13.5 + b ? PURPLE : ORANGE), two), made = lines(mesh, rgb)!;
      expect(made.toGrooves).toBeGreaterThan(0);
      for (const q of patch(made.mesh, rgb, PURPLE).edge) if (q[1] > 3 && q[1] < 21) expect(Math.min(Math.abs(q[0] - 10.5), Math.abs(q[0] - 13.5))).toBeLessThan(0.35);
    }
  });
  it('a straight line beside its straight groove is something to do (review of CX-80)', () => {
    const { mesh, rgb } = sheet((c) => (c[2] < 5 || c[0] < 11.1 ? PINK : PURPLE), groove), found = unevenColours(mesh, rgb, null, splitterDefaults.filaments.most, D), done = lines(mesh, rgb)!;
    expect(found.toGrooves).toBeGreaterThan(0);
    expect(found.places.length).toBeGreaterThan(0);
    // And once it is done there is nothing left.
    const again = Uint8Array.from({ length: 3 * done.mesh.source.length }, (_, i) => { const s = done.mesh.source[Math.floor(i / 3)]!; return rgb[3 * Math.max(s, likeOf(s)) + (i % 3)]!; });
    expect(unevenColours({ ...done.mesh, source: done.mesh.source.map((_, t) => t) }, again, null, splitterDefaults.filaments.most, D).toGrooves).toBe(0);
  });
  it('green between black and white is no blend of the two', () => {
    // A ring of single triangles in several shades each, as an iris along its picture.
    const GREEN: Rgb = [96, 106, 80], rgb = painted(ball, (c) => { const d = R * turnOf(c); return d < 6 ? BLACK : d < 6.8 ? GREEN : WHITE; }), mixed = Uint8Array.from({ length: ball.source.length }, (_, t) => Number(Math.abs(R * turnOf(middle(ball, t)) - 6.4) < 0.4)), { hueOff: _h, ...before } = D;
    const share = (sizes: typeof before): number => patch(colourLines(ball, rgb, mixed, splitterDefaults.filaments.most, sizes)!.mesh, rgb, GREEN).mm2 / patch(ball, rgb, GREEN).mm2;
    expect(share(before)).toBeLessThan(0.1);
    expect(share(D)).toBeGreaterThan(0.6);
  });
});
