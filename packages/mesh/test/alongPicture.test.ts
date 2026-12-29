/** Colour lines of a model that is painted by a picture finer than its triangles (CX-62), on a ball made up here. */
import { splitterDefaults } from '@charm-studio/defaults';
import { beforeAll, describe, expect, it } from 'vitest';
import { alongPicture, carryChoice, checkMesh, colourLines, connect, likeOf, liesOn, loadEngine, packChoice, triangleArea, unevenColours, unpackChoice, volume, type Engine, type PaintedPicture, type TriMesh, type Vec3 } from '../src/index';
import { neighboursOf } from '../src/regions';
import { withoutSplinters } from '../src/splinters';
import { thinBits } from '../src/thinBits';
import { sphere } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

type Local = TriMesh & { source: Int32Array };
type Rgb = [number, number, number];
const D = splitterDefaults.colourLines, A = splitterDefaults.alongPicture, MOST = splitterDefaults.filaments.most, R = 20, ORANGE: Rgb = [220, 110, 40], BLACK: Rgb = [15, 15, 18], WHITE: Rgb = [245, 245, 245], W = 2048, H = 1024;
/** Triangles about 2.6 mm long, a dot of the picture 0.06 mm. */
const ball = connect(sphere(R, 24)), n = ball.source.length;
const SPOT: Vec3 = [Math.cos(0.3) * Math.cos(2), Math.cos(0.3) * Math.sin(2), Math.sin(0.3)], off = (c: Vec3): number => R * Math.acos(Math.min(1, (c[0] * SPOT[0] + c[1] * SPOT[1] + c[2] * SPOT[2]) / Math.hypot(...c)));
const middle = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;

/** The ball with its picture, and what the app reads from that for each triangle: the mean of four places, and whether they differ. */
function painted(colour: (c: Vec3) => Rgb, body = ball): { picture: PaintedPicture; rgb: Uint8Array; mixed: Uint8Array } {
  const n = body.source.length, data = new Uint8Array(4 * W * H), positions = new Float32Array(9 * n), uv = new Float32Array(6 * n), rgb = new Uint8Array(3 * n), mixed = new Uint8Array(n);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = (2 * Math.PI * (x + 0.5)) / W, b = Math.PI * ((y + 0.5) / H - 0.5); data.set([...colour([Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)]), 255], 4 * (y * W + x)); }
  for (let t = 0; t < n; t++) {
    // Each triangle with corners of its own: where the picture ends, a point lies at both of its sides.
    const mid = middle(body, t), at = Math.atan2(mid[1], mid[0]);
    for (let k = 0; k < 3; k++) {
      const v = 3 * body.indices[3 * t + k]!, c: Vec3 = [body.positions[v]!, body.positions[v + 1]!, body.positions[v + 2]!], turn = Math.hypot(c[0], c[1]) < 1e-6 ? at : Math.atan2(c[1], c[0]), near = turn + 2 * Math.PI * Math.round((at - turn) / (2 * Math.PI));
      positions.set(c, 9 * t + 3 * k);
      uv.set([near / (2 * Math.PI), 0.5 + Math.asin(Math.max(-1, Math.min(1, c[2] / R))) / Math.PI], 6 * t + 2 * k);
    }
    const seen = [[1 / 3, 1 / 3, 1 / 3], [2 / 3, 1 / 6, 1 / 6], [1 / 6, 2 / 3, 1 / 6], [1 / 6, 1 / 6, 2 / 3]].map((s) => colour([0, 1, 2].map((k) => s.reduce((r, e, i) => r + e * positions[9 * t + 3 * i + k]!, 0)) as Vec3));
    rgb.set([0, 1, 2].map((k) => seen.reduce((s, c) => s + c[k]!, 0) / 4), 3 * t);
    mixed[t] = seen.some((c) => c.some((v, k) => Math.abs(v - seen[0]![k]!) > 24)) ? 1 : 0;
  }
  return { picture: { width: W, height: H, data, uv, on: { positions, indices: Uint32Array.from({ length: 3 * n }, (_, i) => i) } }, rgb, mixed };
}
/** Triangles that show the picture of a triangle of the model that they do not lie on. */
const astray = (mesh: Local, body: Local): number => [...mesh.source.keys()].filter((t) => { const s = mesh.source[t]!; if (s < 0) return false; const m = middle(mesh, t), o = middle(body, s), v = body.positions, i = 3 * body.indices[3 * s]!; return Math.hypot(...m.map((c, k) => c - o[k]!)) > 1.5 * Math.hypot(...o.map((c, k) => c - v[i + k]!)); }).length;
/** The filament a triangle is seen in: on a triangle of the model the picture there, else the colour of the one it looks like. */
const shown = (mesh: Local, p: ReturnType<typeof painted>, colour: (c: Vec3) => Rgb, t: number): Rgb => { const s = mesh.source[t]!; return s >= 0 ? colour(middle(mesh, t)) : [...p.rgb.subarray(3 * likeOf(s), 3 * likeOf(s) + 3)] as Rgb; };
const dark = (c: Rgb): boolean => c[0] < 100;
/** How far the points where dark ends are from the middle of the spot. */
function edgeOf(mesh: Local, is: (t: number) => boolean): number[] {
  const near = neighboursOf(mesh.indices, mesh.positions.length / 3), out: number[] = [];
  for (let t = 0; t < mesh.source.length; t++) if (is(t)) for (let k = 0; k < 3; k++) if (!is(near[3 * t + k]!)) { const v = 3 * mesh.indices[3 * t + k]!; out.push(off([mesh.positions[v]!, mesh.positions[v + 1]!, mesh.positions[v + 2]!])); }
  return out;
}

describe('a model painted by a picture finer than its triangles', () => {
  const spot = (c: Vec3): Rgb => (off(c) < 5 ? BLACK : ORANGE), p = painted(spot), along = { picture: p.picture, sizes: A };
  const isDark = (m: Local) => (t: number): boolean => dark(shown(m, p, spot, t));

  it('is divided only along the edge of a colour, without a gap, and its shape stays', () => {
    const { mesh, piece } = alongPicture(ball, p.rgb, p.mixed, (r) => (r < 100 ? 1 : 0), p.picture, A.stepMm), { positions: q, indices: x } = mesh;
    expect(checkMesh(engine, mesh).ready).toBe(true);
    expect(volume(mesh)).toBeCloseTo(volume(ball), 2);
    expect([...mesh.source].every((s) => s >= 0 && s < n)).toBe(true);
    const far = [...piece.keys()].filter((t) => piece[t]).map((t) => Math.abs(off(middle(mesh, t)) - 5));
    expect(far.length).toBeGreaterThan(100);
    expect(Math.max(...far)).toBeLessThan(3);
    // The other side of the ball has the triangles it had.
    expect([...mesh.source.keys()].filter((t) => off(middle(mesh, t)) > 12)).toHaveLength([...ball.source.keys()].filter((t) => off(middle(ball, t)) > 12).length);
    // Where an edge of the picture goes well through it, it is as small as asked for.
    for (let t = 0; t < mesh.source.length; t++) {
      const c = [0, 1, 2].map((k) => 3 * x[3 * t + k]!), o = c.map((v) => off([q[v]!, q[v + 1]!, q[v + 2]!]));
      if (Math.min(...o) < 4.8 && Math.max(...o) > 5.2) expect(Math.max(...c.map((a, k) => Math.hypot(...[0, 1, 2].map((i) => q[a + i]! - q[c[(k + 1) % 3]! + i]!))))).toBeLessThanOrEqual(A.stepMm + 1e-4);
    }
  });

  it('keeps a round spot round: its edge is where the picture has it', () => {
    const before = colourLines(ball, p.rgb, p.mixed, MOST, D)!.mesh, now = colourLines(ball, p.rgb, p.mixed, MOST, D, along)!, wrong = (m: Local): number => Math.max(...edgeOf(m, isDark(m)).map((d) => Math.abs(d - 5)));
    // By its triangles alone the edge had corners.
    expect(wrong(before)).toBeGreaterThan(0.4);
    expect(wrong(now.mesh)).toBeLessThan(0.14);
    expect(checkMesh(engine, now.mesh).ready).toBe(true);
    expect(volume(now.mesh)).toBeCloseTo(volume(ball), 1);
  });

  it('tells an edge between two colours from light and shade of one, which needs no triangle of its own', () => {
    const p = painted((c) => (off(c) < 5 ? BLACK : c[2] > -0.6 ? ORANGE : [180, 88, 30])), { edged } = colourLines(ball, p.rgb, p.mixed, MOST, D, { picture: p.picture, sizes: A })!;
    let beside = 0, shade = 0;
    p.mixed.forEach((m, t) => {
      if (!m) return;
      const d = off(middle(ball, t));
      if (Math.abs(d - 5) < 1) beside += edged![t]!;
      if (d > 12) { shade++; expect(edged![t]).toBe(0); }
    });
    expect(beside).toBeGreaterThan(5);
    expect(shade).toBeGreaterThan(5);
  });
  it('takes splinters out beside its lines, but not where they are to stay', () => {
    const raw = colourLines(ball, p.rgb, p.mixed, MOST, { ...D, splinterMm: 0 }, along)!.mesh, count = (m: Local, half: boolean): number => m.source.reduce((s, _, t) => s + (middle(m, t)[2] > R * SPOT[2] === half ? 1 : 0), 0);
    const all = withoutSplinters(raw, ball.positions, D.splinterMm), some = withoutSplinters(raw, ball.positions, D.splinterMm, (_x, _y, z) => z > R * SPOT[2] - 1);
    expect(count(all, true)).toBeLessThan(count(raw, true));
    expect(count(some, true)).toBe(count(raw, true));
    expect(count(some, false)).toBeLessThan(count(raw, false));
    expect(checkMesh(engine, some).issues).toEqual([]);
  });

  it('leaves no shade in between: a piece beside the edge has one of the two colours', () => {
    const { mesh } = colourLines(ball, p.rgb, p.mixed, MOST, D, along)!;
    for (let t = 0; t < mesh.source.length; t++) if (mesh.source[t]! < 0) expect([ORANGE.join(), BLACK.join()]).toContain(shown(mesh, p, spot, t).join());
  });

  it('keeps a stripe thinner than the triangles, in a colour that the model has elsewhere too', () => {
    // White on the far side: a colour that no triangle has all over it is nowhere to be taken from, and such a stripe is lost.
    const ring = (c: Vec3): Rgb => (off(c) < 5 ? BLACK : off(c) < 6 || off(c) > 50 ? WHITE : ORANGE), q = painted(ring), { mesh } = colourLines(ball, q.rgb, q.mixed, MOST, D, { picture: q.picture, sizes: A })!;
    const white = [...mesh.source.keys()].filter((t) => off(middle(mesh, t)) < 20 && shown(mesh, q, ring, t)[2] > 200).reduce((s, t) => s + triangleArea(mesh.positions, mesh.indices, t), 0);
    expect(white / (2 * Math.PI * R * R * (Math.cos(5 / R) - Math.cos(6 / R)))).toBeCloseTo(1, 1);
  });

  it('does not spread the soft edge of a picture: what is repainted has a colour of its own, not the mean of two', () => {
    // Over 2.4 mm from the one to the other, on triangles of 0.5 mm: many lie all in between.
    const body = connect(sphere(R, 120));
    const soft = (c: Vec3): Rgb => { const w = Math.max(0, Math.min(1, (off(c) - 3.8) / 2.4)); return BLACK.map((v, k) => v + w * (ORANGE[k]! - v)) as Rgb; }, q = painted(soft, body), { mesh } = colourLines(body, q.rgb, q.mixed, MOST, D, { picture: q.picture, sizes: A })!;
    const worst = Math.max(...[...mesh.source.keys()].filter((t) => mesh.source[t]! < 0).map((t) => { const c = shown(mesh, q, soft, t); return Math.min(...[ORANGE, BLACK].map((o) => Math.hypot(...o.map((v, k) => v - c[k]!)))); }));
    expect(worst).toBeLessThan(30);
    expect(astray(mesh, body)).toBe(0);
  });

  it.each([[60, 0.5], [60, 1], [60, 2.4], [90, 1.6], [120, 1], [120, 2.4]])('paints nothing in a mix along a soft edge: a ball of %i, an edge of %f mm (review of CX-80)', (fine, wide) => {
    const body = connect(sphere(R, fine)), soft = (c: Vec3): Rgb => { const w = Math.max(0, Math.min(1, (off(c) - 5 + wide / 2) / wide)); return BLACK.map((v, k) => v + w * (ORANGE[k]! - v)) as Rgb; }, q = painted(soft, body), { softMm: _s, ...without } = D;
    /** What was repainted further than so much from both colours, mm2. */
    const mixed = (sizes: typeof D, most: number): number => { const { mesh } = colourLines(body, q.rgb, q.mixed, MOST, sizes, { picture: q.picture, sizes: A })!; return mesh.source.reduce((s, v, t) => { const c = shown(mesh, q, soft, t); return v < -1 && Math.min(...[ORANGE, BLACK].map((o) => Math.hypot(...o.map((e, k) => e - c[k]!)))) > most ? s + triangleArea(mesh.positions, mesh.indices, t) : s; }, 0); };
    expect(mixed(D, 30)).toBe(0);
    // And no more that is only a little off than where nothing but whole triangles shows the picture.
    expect(mixed(D, 10)).toBeLessThanOrEqual(mixed(without as typeof D, 10) + 0.01);
  });

  it('ends the soft edge of a picture where the line lies in a groove, and leaves it on flat skin', () => {
    // From pink to purple over 1.2 mm; two parts of one model meet in the groove.
    const PINK: Rgb = [250, 193, 206], PURPLE: Rgb = [189, 120, 195], ball2 = connect(sphere(R, 120));
    const soft = (c: Vec3): Rgb => { const w = Math.max(0, Math.min(1, (off(c) - 4.4) / 1.2)); return PINK.map((v, k) => v + w * (PURPLE[k]! - v)) as Rgb; };
    const left = (deepMm: number): number => {
      const positions = ball2.positions.slice();
      for (let v = 0; v < positions.length; v += 3) { const c: Vec3 = [positions[v]!, positions[v + 1]!, positions[v + 2]!], down = 1 - (deepMm * Math.exp(-(((off(c) - 5) / 0.45) ** 2))) / R; for (let k = 0; k < 3; k++) positions[v + k]! *= down; }
      const body = { ...ball2, positions }, q = painted(soft, body), { mesh } = colourLines(body, q.rgb, q.mixed, MOST, D, { picture: q.picture, sizes: A })!;
      expect(checkMesh(engine, mesh).ready).toBe(true);
      // Skin beside the line that is shown in neither of the two.
      return [...mesh.source.keys()].reduce((s, t) => { const c = shown(mesh, q, soft, t); return Math.abs(off(middle(mesh, t)) - 5) < 0.5 && Math.min(...[PINK, PURPLE].map((o) => Math.hypot(...o.map((v, k) => v - c[k]!)))) > 20 ? s + triangleArea(mesh.positions, mesh.indices, t) : s; }, 0);
    }, groove = left(0.4), flat = left(0);
    expect(flat).toBeGreaterThan(5);
    expect(groove).toBeLessThan(0.15 * flat);
  });

  it('gives a small patch the colour of what is near it, so that a choice of one spot does not take a bit of another', () => {
    // A dark dot too small for a triangle of its own beside one dark spot, and a second spot, a shade darker, on the other side.
    const at = (deg: number): Vec3 => { const a = 2 + (deg * Math.PI) / 180; return [Math.cos(0.3) * Math.cos(a), Math.cos(0.3) * Math.sin(a), Math.sin(0.3)]; }, from = (c: Vec3, o: Vec3): number => R * Math.acos(Math.max(-1, Math.min(1, (c[0] * o[0] + c[1] * o[1] + c[2] * o[2]) / Math.hypot(...c))));
    const other = at(170), dot = at(28), two = (c: Vec3): Rgb => (from(c, SPOT) < 5 ? [22, 22, 25] : from(c, other) < 5 ? BLACK : from(c, dot) < 0.9 ? BLACK : ORANGE), q = painted(two), { mesh } = colourLines(ball, q.rgb, q.mixed, MOST, D, { picture: q.picture, sizes: A })!;
    const inDot = [...mesh.source.keys()].filter((t) => from(middle(mesh, t), dot) < 0.6);
    expect(inDot.length).toBeGreaterThan(5);
    for (const t of inDot) { expect(dark(shown(mesh, q, two, t))).toBe(true); expect(from(middle(ball, Math.max(mesh.source[t]!, likeOf(mesh.source[t]!))), other)).toBeGreaterThan(20); }
  });

  it.each([1.2, 1.5, 1.8])('leaves a small patch its own shade, not the clean colour of its filament from elsewhere: a pink sole of %f mm and a red dress', (r) => {
    // Pink is on the way from red to cream, so all of the patch counts as a blend.
    const PINK: Rgb = [240, 112, 128], CREAM: Rgb = [251, 215, 197], RED: Rgb = [239, 31, 43], up = (c: Vec3): number => R * Math.acos(Math.min(1, c[2] / Math.hypot(...c))), sole = (c: Vec3): Rgb => (up(c) < r ? PINK : c[2] / Math.hypot(...c) < -0.5 ? RED : CREAM), q = painted(sole), { mesh } = colourLines(ball, q.rgb, q.mixed, MOST, D, { picture: q.picture, sizes: A })!;
    const mm2 = (is: (c: Rgb) => boolean): number => [...mesh.source.keys()].filter((t) => up(middle(mesh, t)) < 9 && is(shown(mesh, q, sole, t))).reduce((s, t) => s + triangleArea(mesh.positions, mesh.indices, t), 0);
    expect(mm2((c) => c[1] < 100)).toBe(0);
    expect(mm2((c) => c[1] < 140)).toBeGreaterThan(0.8 * Math.PI * r * r);
  });
  it('leaves nothing thinner than a printed line in a colour that is neither that of the picture nor that round it: the pale of a claw on a sole', () => {
    // A sole with a pattern and a claw in it that is paler, one filament both, on orange with a soft edge.
    const body = connect(sphere(R, 60)), CLAW: Rgb = [182, 183, 185], sole = (c: Vec3): Rgb => { const v = Math.sin(9 * c[0]) * Math.sin(9 * c[1]) * Math.sin(9 * c[2]) > 0.1 ? 142 : 170; return [v, v - 9, v - 24]; };
    const claw = (c: Vec3, more = 0): boolean => { const a = Math.atan2(c[1], c[0]) - 2; return off(c) > 4.5 - more && off(c) < 8 + more && Math.abs(a) < 0.09 + more / 15; };
    const foot = (c: Vec3): Rgb => { if (claw(c)) return CLAW; const w = Math.max(0, Math.min(1, (off(c) - 5.8) / 0.4)); return sole(c).map((v, k) => v + w * (ORANGE[k]! - v)) as Rgb; }, q = painted(foot, body);
    // The pattern goes over every triangle of the sole.
    for (let t = 0; t < q.mixed.length; t++) { const m = middle(body, t); if (off(m) < 6 && !claw(m)) q.mixed[t] = 1; }
    /** Skin in the pale of the claw that is neither claw nor right beside it, mm2. */
    const pale = (sizes: typeof A, lines: Parameters<typeof colourLines>[4] = D): number => { const { thin, ...rest } = sizes, { mesh } = colourLines(body, q.rgb, q.mixed, MOST, lines, { picture: q.picture, sizes: thin ? sizes : rest })!; expect(checkMesh(engine, mesh).ready).toBe(true); expect(astray(mesh, body)).toBe(0); return [...mesh.source.keys()].filter((t) => { const m = middle(mesh, t); return mesh.source[t]! < 0 && !claw(m, 0.4) && shown(mesh, q, foot, t)[2] > 170; }).reduce((s, t) => s + triangleArea(mesh.positions, mesh.indices, t), 0); };
    // A step from before has neither the sizes for thin bits nor those for grooves.
    const { grooves: _, softMm: __, hueOff: ___, ...lines } = D, before = pale({ ...A, thin: undefined } as unknown as typeof A, lines), now = pale(A);
    expect(before).toBeGreaterThan(1);
    expect(now).toBeLessThan(0.3 * before);
  });

  it('a spot chosen on the model before is chosen along its new line, just so when the choice is kept as text', () => {
    // Chosen by whole triangles, as a plan does: its edge has corners up to a millimetre off.
    const chosen = Uint8Array.from(ball.source, (_, t) => (off(middle(ball, t)) < 5 ? 1 : 0)), { mesh } = colourLines(ball, p.rgb, p.mixed, MOST, D, along)!, on = liesOn(mesh, ball), wrong = (is: Uint8Array): number => Math.max(...edgeOf(mesh, (t) => !!is[t]).map((d) => Math.abs(d - 5)));
    const carried = carryChoice(ball, chosen, mesh, on, 3);
    expect(unpackChoice(mesh, packChoice(mesh, carried))).toEqual(carried);
    expect(wrong(carried)).toBeLessThan(0.14);
    // No further than asked for: where that is nothing, it is as it lies.
    expect(carryChoice(ball, chosen, mesh, on, 0)).toEqual(Uint8Array.from(on, (t) => chosen[t]!));
    // By where each triangle lies.
    expect(wrong(Uint8Array.from(on, (t) => chosen[t]!))).toBeGreaterThan(0.5);
  });

  it('finds the line with it as without it, and works the same twice', () => {
    expect(unevenColours(ball, p.rgb, p.mixed, MOST, D, along).lines).toBe(1);
    const [a, b] = [0, 1].map(() => colourLines(ball, p.rgb, p.mixed, MOST, D, along)!.mesh);
    expect(a).toEqual(b);
  });
});

describe('bits too thin to print', () => {
  // A flat sheet of squares of 0.1 mm, two triangles each, 6 mm by 6.
  const N = 60, at = (i: number, j: number): number => j * (N + 1) + i, positions = new Float32Array(3 * (N + 1) ** 2), indices = new Uint32Array(6 * N * N);
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) positions.set([i / 10, j / 10, 0], 3 * at(i, j));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) indices.set([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1)], 6 * (j * N + i));
  const sheet: TriMesh = { positions, indices }, near = neighboursOf(indices, positions.length / 3), PALE: Rgb = [230, 230, 230], SOLE: Rgb = [150, 140, 125], sizes = A.thin;
  /** A pale square of 2 mm with a tail 0.2 mm wide, on a sole. */
  const tail = (x: number, y: number): boolean => x > 3 && x < 5 && y > 2 && y < 2.2, square = (x: number, y: number): boolean => x > 1 && x < 3 && y > 2 && y < 4;
  const coloured = (of: (x: number, y: number) => Rgb): Uint8Array => Uint8Array.from({ length: indices.length }, (_, i) => { const m = middle(sheet, Math.floor(i / 3)); return of(m[0], m[1])[i % 3]!; });
  const settle = (picture: Uint8Array): { colour: Uint8Array; bits: number[][] } => { const colour = coloured((x, y) => (tail(x, y) || square(x, y) ? PALE : SOLE)), bits = thinBits(sheet, near, colour, picture, new Uint8Array(indices.length / 3).fill(1), sizes, (t, o) => colour.copyWithin(3 * t, 3 * o, 3 * o + 3)); return { colour, bits }; };

  it('takes one that hangs on a larger patch of its colour, and leaves the patch', () => {
    const want = coloured((x, y) => (square(x, y) ? PALE : SOLE)), { colour, bits } = settle(want);
    expect(bits.length).toBeGreaterThan(0);
    let wrong = 0;
    for (let i = 0; i < want.length; i += 3) if (want[i] !== colour[i]) wrong += 0.005;
    // The tail is 0.4 mm2; its root, a line wide, may stay.
    expect(wrong).toBeLessThan(0.1);
  });

  it('leaves one that the picture has', () => {
    const picture = coloured((x, y) => (tail(x, y) || square(x, y) ? PALE : SOLE)), { colour, bits } = settle(picture);
    expect(bits).toEqual([]);
    expect(colour).toEqual(picture);
  });
});
