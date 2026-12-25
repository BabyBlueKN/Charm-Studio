/** Heal colours (CX-66), on bodies painted by a picture that is made here. */
import { splitterDefaults } from '@charm-studio/defaults';
import { beforeAll, describe, expect, it } from 'vitest';
import { checkMesh, connect, heal, healFind, healPaint, likeOf, loadEngine, triangleArea, volume, type Engine, type HealMark, type HealPaint, type HealSizes, type TriMesh, type Vec3 } from '../src/index';
import { box, sphere } from './shapes';

type Local = TriMesh & { source: Int32Array };
type Rgb = [number, number, number];
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

const D = splitterDefaults, H = D.heal, SIZES: HealSizes = { reachMm: H.reachMm, mostReachMm: H.mostReachMm, mostMm2: H.mostMm2, smudgeMm: H.smudgeMm, rimMm: H.rimMm, roundMm: H.roundMm, differs: H.differs, mostDiffers: H.mostDiffers, leastShare: H.leastShare, holeMm2: H.holeMm2, light: H.light, alike: H.alike, strokeTimes: H.strokeTimes, crumbMm2: H.crumbMm2, foldCos: H.foldCos, lines: D.colourLines, picture: D.alongPicture, mostColours: D.filaments.most };
const BROWN: Rgb = [92, 45, 32], YELLOW: Rgb = [245, 205, 90], PINK: Rgb = [235, 190, 180], W = 2048, R = 20;
const middle = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
const mix = (a: Rgb, b: Rgb, s: number): Rgb => a.map((v, k) => Math.round(v + s * (b[k]! - v))) as Rgb;

/** A body with a picture: `at` gives the place in the picture, 0 to 1, of a point, `back` the point of such a place. */
interface Painted { mesh: Local; paint: HealPaint; colour: (c: Vec3) => Rgb }
function painted(mesh: Local, at: (c: Vec3, mid: Vec3) => [number, number], back: (u: number, v: number) => Vec3, colour: (c: Vec3) => Rgb, h = W / 2): Painted {
  const n = mesh.source.length, data = new Uint8Array(4 * W * h), positions = new Float32Array(9 * n), uv = new Float32Array(6 * n), rgb = new Uint8Array(3 * n), mixed = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) data.set([...colour(back((x + 0.5) / W, (y + 0.5) / h)), 255], 4 * (y * W + x));
  const read = (u: number, v: number): Rgb => { const o = 4 * (Math.min(h - 1, Math.floor((v - Math.floor(v)) * h)) * W + Math.min(W - 1, Math.floor((u - Math.floor(u)) * W))); return [data[o]!, data[o + 1]!, data[o + 2]!]; };
  for (let t = 0; t < n; t++) {
    const mid = middle(mesh, t);
    for (let k = 0; k < 3; k++) { const v = 3 * mesh.indices[3 * t + k]!, c: Vec3 = [mesh.positions[v]!, mesh.positions[v + 1]!, mesh.positions[v + 2]!]; positions.set(c, 9 * t + 3 * k); uv.set(at(c, mid), 6 * t + 2 * k); }
    const seen = [[1 / 3, 1 / 3, 1 / 3], [2 / 3, 1 / 6, 1 / 6], [1 / 6, 2 / 3, 1 / 6], [1 / 6, 1 / 6, 2 / 3], [0.9, 0.05, 0.05], [0.05, 0.9, 0.05], [0.05, 0.05, 0.9]].map((s) => read(s.reduce((r, e, i) => r + e * uv[6 * t + 2 * i]!, 0), s.reduce((r, e, i) => r + e * uv[6 * t + 2 * i + 1]!, 0)));
    rgb.set([0, 1, 2].map((k) => seen.slice(0, 4).reduce((s, c) => s + c[k]!, 0) / 4), 3 * t);
    mixed[t] = seen.some((c) => c.some((v, k) => Math.abs(v - seen[0]![k]!) > 24)) ? 1 : 0;
  }
  const on = { positions, indices: Uint32Array.from({ length: 3 * n }, (_, i) => i) };
  return { mesh, colour, paint: healPaint(on, { rgb, mixed, picture: { width: W, height: h, data, uv, on } }, SIZES) };
}
const ball = connect(sphere(R, 40));
const onBall = (colour: (c: Vec3) => Rgb, mesh: Local = ball): Painted => painted(mesh, (c, mid) => { const a = Math.atan2(mid[1], mid[0]), turn = Math.hypot(c[0], c[1]) < 1e-6 ? a : Math.atan2(c[1], c[0]); return [(turn + 2 * Math.PI * Math.round((a - turn) / (2 * Math.PI))) / (2 * Math.PI), 0.5 + Math.asin(Math.max(-1, Math.min(1, c[2] / R))) / Math.PI]; }, (u, v) => { const a = 2 * Math.PI * u, b = Math.PI * (v - 0.5); return [R * Math.cos(b) * Math.cos(a), R * Math.cos(b) * Math.sin(a), R * Math.sin(b)]; }, colour);
const from = (c: Vec3, q: Vec3): number => R * Math.acos(Math.min(1, (c[0] * q[0] + c[1] * q[1] + c[2] * q[2]) / (Math.hypot(...c) * Math.hypot(...q))));
/** What a triangle is seen in: on its own place the picture there, else the colour it is lent. */
const seenAt = ({ colour, paint }: Painted, m: Local, t: number): Rgb => { const s = m.source[t]!; return s >= 0 ? colour(middle(m, t)) : [...paint.rgb.subarray(3 * likeOf(s), 3 * likeOf(s) + 3)] as Rgb; };
const differ = (a: Rgb, b: Rgb): number => Math.max(...a.map((v, k) => Math.abs(v - b[k]!)));
const areaOf = (m: Local, want: (t: number) => boolean): number => { let s = 0; for (let t = 0; t < m.source.length; t++) if (want(t)) s += triangleArea(m.positions, m.indices, t); return s; };
const click = (q: Vec3): HealMark => ({ lines: [[q]] });
const done = (p: Painted, mark: HealMark, mesh = p.mesh): Local => { const r = heal(mesh, p.paint, mark, SIZES); if (!r.ok) throw new Error(r.why); return r.mesh; };
/** The same shape, closed, with no triangle turned over. */
function sound(was: Local, now: Local): void {
  const h = checkMesh(engine, now);
  expect(h.issues).toEqual([]);
  expect(h.ready).toBe(true);
  expect(Math.abs(volume(now) - volume(was))).toBeLessThan(1e-4 * volume(was));
}

const SPOT: Vec3 = [R * Math.cos(2.1), R * Math.sin(2.1), 0];
describe('a patch of a wrong colour with a smudge round it', () => {
  /** Yellow, 5 mm wide, in brown; round it a dark smudge that fades over 1.5 mm. */
  const smudged = (c: Vec3): Rgb => { const d = from(c, SPOT); return d < 2.5 ? YELLOW : d < 4 ? mix(mix(BROWN, YELLOW, 0.3), BROWN, (d - 2.5) / 1.5) : BROWN; }, p = onBall(smudged);

  it('is lit up as it is, and healed with one click: nothing of it or its smudge is left', () => {
    const found = healFind(ball, p.paint, click(SPOT), SIZES);
    if (!found.ok) throw new Error(found.why);
    expect(found.mm2).toBeGreaterThan(Math.PI * 2.5 ** 2 * 0.95);
    expect(found.mm2).toBeLessThan(Math.PI * 5.5 ** 2);
    const now = done(p, click(SPOT));
    sound(ball, now);
    expect(areaOf(now, (t) => differ(seenAt(p, now, t), BROWN) > 24)).toBeLessThan(0.1);
    // What lies further off is as it was, triangle for triangle.
    expect(areaOf(now, (t) => now.source[t]! < 0 && from(middle(now, t), SPOT) > 7)).toBe(0);
  });
  it('comes out the same when it is done again', () => {
    const a = done(p, click(SPOT)), b = done(p, click(SPOT));
    expect([a.positions, a.indices, a.source]).toEqual([b.positions, b.indices, b.source]);
  });
  it('is healed by a click on its smudge too, and by a brush over a part of it', () => {
    const beside: Vec3 = [R * Math.cos(2.1 + 3 / R), R * Math.sin(2.1 + 3 / R), 0];
    for (const mark of [click(beside), { lines: [[SPOT]], radiusMm: 1.5, eye: SPOT.map((v) => 5 * v) as Vec3 }]) {
      const now = done(p, mark);
      sound(ball, now);
      expect(areaOf(now, (t) => differ(seenAt(p, now, t), BROWN) > 24)).toBeLessThan(0.1);
    }
  });
  it('takes a chosen colour of the model instead', () => {
    const q = onBall((c) => (c[2] < -8 ? PINK : smudged(c))), pink = q.paint.colours.find((c) => differ(c.rgb.map(Math.round) as Rgb, PINK) < 12)!, now = done(q, { ...click(SPOT), to: pink.triangle });
    sound(ball, now);
    expect(areaOf(now, (t) => from(middle(now, t), SPOT) < 2.3 && differ(seenAt(q, now, t), PINK) > 12)).toBe(0);
  });
  it('is gone after a small stroke somewhere over it, whatever the triangles', () => {
    const coarse = onBall(smudged, connect(sphere(R, 24)));
    for (const [turn, up, radiusMm] of [[0.03, -0.02, 1.1], [-0.04, 0.03, 1.5], [0, 0.05, 2.4]] as const) {
      const at = [-0.03, 0, 0.03].map((s): Vec3 => [R * Math.cos(2.1 + turn + s) * Math.cos(up), R * Math.sin(2.1 + turn + s) * Math.cos(up), R * Math.sin(up)]), now = done(coarse, { lines: [at], radiusMm, eye: SPOT.map((v) => 5 * v) as Vec3 });
      sound(coarse.mesh, now);
      // Of 50 mm2 at most a hundredth, in shades that are almost the brown.
      expect(areaOf(now, (t) => differ(seenAt(coarse, now, t), BROWN) > 32)).toBeLessThan(0.5);
    }
  });
  it('leaves a real button beside it as it is', () => {
    const BLUE: Rgb = [40, 80, 190], AT: Vec3 = [R * Math.cos(2.1 + 6.5 / R), R * Math.sin(2.1 + 6.5 / R), 0], q = onBall((c) => (from(c, AT) < 1.8 ? BLUE : smudged(c)));
    const now = done(q, click(SPOT));
    sound(ball, now);
    expect(areaOf(now, (t) => now.source[t]! < 0 && from(middle(now, t), AT) < 1.8)).toBe(0);
    expect(areaOf(now, (t) => from(middle(now, t), SPOT) < 4 && differ(seenAt(q, now, t), BROWN) > 24)).toBeLessThan(0.1);
  });
  it('says so when the click is on a large area', () => {
    expect(heal(ball, p.paint, click([0, 0, R]), SIZES)).toEqual({ ok: false, why: 'large' });
  });
});

describe('where two colours meet beside the patch', () => {
  // The line between them passes 1 mm beside the middle of the patch, so one side has much more of the rim than the other.
  const half = (c: Vec3): Rgb => (c[2] > 1 ? BROWN : PINK), p = onBall((c) => (from(c, SPOT) < 3 ? YELLOW : half(c)));
  it.each([['a click', click(SPOT)], ['a brush', { lines: [[SPOT]], radiusMm: 3.5, eye: SPOT.map((v) => 5 * v) as Vec3 }]] as const)('the line goes straight on through it, healed by %s', (_, mark) => {
    const now = done(p, mark as HealMark);
    sound(ball, now);
    // Of its rim, 19 mm long, not a hundredth of a millimetre: less than a dot of the picture.
    expect(areaOf(now, (t) => differ(seenAt(p, now, t), YELLOW) < 40)).toBeLessThan(0.19);
    const wrong = [...now.source.keys()].filter((t) => now.source[t]! < 0 && from(middle(now, t), SPOT) < 3 && differ(seenAt(p, now, t), half(middle(now, t))) > 24);
    expect(Math.max(0, ...wrong.map((t) => Math.abs(middle(now, t)[2] - 1)))).toBeLessThan(0.3);
  });
});

it('a brush paints only what is seen from where it is drawn: the other side of a thin part keeps its colour', () => {
  // A wall of 30 x 0.8 x 30 mm, the front brown and the back yellow; one picture for both, each on its half.
  const wall = (() => { const { positions, indices } = box(30, 0.8, 30); return connect({ positions, indices }); })();
  const isBack = (c: Vec3): boolean => c[1] > 0.4, p = painted(wall, (c, mid) => [(isBack(mid) ? 0.5 : 0) + 0.01 + 0.48 * (c[0] / 30), 0.01 + 0.98 * (c[2] / 30)], (u, v) => [((u % 0.5) - 0.01) / 0.48 * 30, u >= 0.5 ? 0.8 : 0, ((v - 0.01) / 0.98) * 30], (c) => (isBack(c) ? YELLOW : BROWN));
  const yellow = p.paint.colours.find((c) => differ(c.rgb.map(Math.round) as Rgb, YELLOW) < 12)!, brown = p.paint.colours.find((c) => differ(c.rgb.map(Math.round) as Rgb, BROWN) < 12)!;
  // Up to the rim and over it.
  const now = done(p, { lines: [[[10, 0, 15], [29.5, 0, 15]]], radiusMm: 3, eye: [15, -200, 15], to: yellow.triangle });
  sound(wall, now);
  const lent = (t: number): boolean => now.source[t]! < 0;
  expect(areaOf(now, (t) => lent(t) && middle(now, t)[1] > 0.01)).toBe(0);
  // 19.5 x 6, half a disc at one end, and what of the other is on the wall.
  expect(areaOf(now, lent)).toBeCloseTo(19.5 * 6 + Math.PI * 4.5 + 2.98, 0);
  const back = done(p, { lines: [[[10, 0.8, 15]]], radiusMm: 3, eye: [15, 200, 15], to: brown.triangle }, now);
  sound(wall, back);
  expect(areaOf(back, (t) => back.source[t]! < 0 && middle(back, t)[1] > 0.79)).toBeCloseTo(Math.PI * 9, 0);
});
