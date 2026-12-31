import { beforeAll, describe, expect, it } from 'vitest';
import { poseDefaults } from '@charm-studio/defaults';
import { checkMesh, crossings, loadEngine, Pose, poseFacts, shortestTurn, thenTurned, turned, type Engine, type Vec3 } from '../src';
import { clicked, PLACES, poseFigure, type PoseFigure } from './poseFigure';

const { sizes } = poseDefaults, DEG = Math.PI / 180;
let engine: Engine, figure: PoseFigure;
beforeAll(async () => { engine = await loadEngine(); figure = poseFigure(engine); });
const take = (from: keyof typeof PLACES, to: keyof typeof PLACES, mesh = figure): Pose => {
  const r = Pose.between(mesh, clicked(mesh, PLACES[from]), clicked(mesh, PLACES[to]), sizes);
  if ('why' in r) throw new Error(`${from} to ${to}: ${r.why}`);
  return r.pose;
};
const where = (v: number, p = figure.positions): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
/** The rounding of a file leaves crossings of a billionth of a millimetre in the figure itself. */
const deep = (p: Float32Array) => crossings(p, figure.indices).filter((c) => c.depthMm > 1e-4);
function bend(pose: Pose, turn: Vec3, soft: number | null = null) {
  const { turn: now, held } = pose.allowed(turn), softMm = pose.reach(now, soft), after = pose.bent(now, softMm);
  return { after, held, now, softMm, facts: poseFacts(figure.positions, after, figure.indices) };
}

describe('turning', () => {
  it('one after the other is the same as both at once', () => {
    const a: Vec3 = [0.4, -0.2, 0.9], b: Vec3 = [-1.1, 0.3, 0.2], v: Vec3 = [3, 1, -2];
    turned(thenTurned(a, b), v).forEach((c, i) => expect(c).toBeCloseTo(turned(b, turned(a, v))[i]!, 9));
    turned(shortestTurn(a, b), a).map((c) => c / Math.hypot(...a)).forEach((c, i) => expect(c).toBeCloseTo(b[i]! / Math.hypot(...b), 9));
  });
});

describe('what goes along', () => {
  it('an arm goes with its hand, and the skirt beside the hand stays to the last bit', () => {
    const pose = take('shoulder', 'hand'), { after } = bend(pose, [0, -60 * DEG, 0]);
    let hand = 0, skirt = 0;
    for (let v = 0; v < after.length / 3; v++) {
      const [x, y, z] = where(v), by = Math.hypot(...where(v, after).map((c, d) => c - where(v)[d]!));
      if (Math.hypot(x - 25, y, z - 33.5) < 4.25 && x > 21.5) { hand++; expect(by).toBeGreaterThan(5); }
      if (z < 45 && Math.hypot(x, y) < 18.05 && x < 16) { skirt++; expect(by).toBe(0); }
    }
    expect(hand).toBeGreaterThan(50);
    expect(skirt).toBeGreaterThan(500);
  });
  it('a head goes whole: it keeps its shape to a thousandth of a millimeter', () => {
    const pose = take('neck', 'crown'), { after } = bend(pose, [0, 0, 60 * DEG]), eyes = [...figure.colours.keys()].filter((v) => figure.colours[v]![0] === 0.1);
    expect(eyes.length).toBeGreaterThan(10);
    for (const v of eyes) expect(Math.hypot(...where(v, after).map((c, d) => c - where(eyes[0]!, after)[d]!))).toBeCloseTo(Math.hypot(...where(v).map((c, d) => c - where(eyes[0]!)[d]!)), 3);
  });
  it('says when a hand is grown together with the skirt, and when the places are on pieces of their own', () => {
    const stuck = poseFigure(engine, 1.2, true), ask = (a: keyof typeof PLACES, b: keyof typeof PLACES) => Pose.between(stuck, clicked(stuck, PLACES[a]), clicked(stuck, PLACES[b]), sizes);
    expect(ask('shoulder', 'hand')).toEqual({ why: 'grown' });
    expect(ask('neck', 'crown')).toHaveProperty('pose');
    const n = figure.positions.length / 3, two = { positions: Float32Array.from([...figure.positions, 60, 0, 0, 70, 0, 0, 60, 10, 0]), indices: Uint32Array.from([...figure.indices, n, n + 1, n + 2]) };
    expect(Pose.between(two, clicked(two, PLACES.neck), { triangle: figure.indices.length / 3, at: [62, 2, 0] }, sizes)).toEqual({ why: 'apart' });
  });
  it('an arm whose hand is joined to the other hand does not move, whichever hand is clicked; the head and a leg still do', () => {
    const joined = poseFigure(engine, 1.2, 'hands'), ask = (a: keyof typeof PLACES, b: keyof typeof PLACES) => { const r = Pose.between(joined, clicked(joined, PLACES[a]), clicked(joined, PLACES[b]), sizes); return 'why' in r ? r.why : 'moves'; };
    for (const from of ['shoulder', 'elbow', 'forearm'] as const) for (const to of ['hands', 'otherHand'] as const) expect(ask(from, to), from + ' to ' + to).toBe('grown');
    expect(ask('neck', 'crown')).toBe('moves');
    expect(ask('knee', 'foot')).toBe('moves');
  });
  it('painting takes a place out of it, softly, and gives it back', () => {
    const pose = take('neck', 'crown'), crown = [...figure.colours.keys()].filter((v) => where(v)[2] > 96), turn: Vec3 = [0, 0, 1], softMm = pose.reach(turn, null), was = pose.bent(turn, softMm);
    pose.paint(crown, -1);
    expect(pose.settlePaint(4)).toBe(true);
    const less = pose.shares(softMm);
    expect(Math.min(...crown.map((v) => less[v]!))).toBeLessThan(0.05);
    pose.paint(crown, 0);
    expect(pose.settlePaint(4)).toBe(false);
    expect(pose.bent(turn, softMm)).toEqual(was);
  });
});

describe('how it bends', () => {
  it.each([
    ['an arm lifted', 'shoulder', 'hand', [0, -60 * DEG, 0]],
    ['a leg bent', 'knee', 'foot', [55 * DEG, 0, 0]],
    ['a head turned', 'neck', 'crown', [0, 0, 45 * DEG]],
    ['a head bowed', 'neck', 'crown', [20 * DEG, 0, 0]],
  ] as const)('%s: closed, nowhere through itself, the volume stays and no triangle is torn', (name, from, to, turn) => {
    const pose = take(from, to), { after, facts, now, softMm } = bend(pose, [...turn]);
    if (process.env.POSE_FACTS) console.log(name, { ...facts, softMm, halfMm: pose.halfMm, mostMm: pose.mostMm, deg: Math.hypot(...now) / DEG, along: pose.along });
    expect(Math.hypot(...now)).toBeGreaterThan(0.6 * Math.hypot(...turn));
    expect(Math.abs(facts.volumeShare)).toBeLessThan(0.001);
    expect(facts.longest).toBeLessThan(1.7);
    expect(facts.shortest).toBeGreaterThan(0.3);
    expect(facts.stretched).toBeLessThan(0.01);
    expect(deep(after)).toEqual([]);
    expect(pose.through(after)).toBe(false);
    expect(checkMesh(engine, { positions: after, indices: figure.indices })).toMatchObject({ ready: true, shells: 1, issues: [] });
  });
  it('stops where the inside would fold, whatever is asked', () => {
    const pose = take('knee', 'foot'), { after, held } = bend(pose, [170 * DEG, 0, 0]);
    expect(held).toBe(true);
    expect(poseFacts(figure.positions, after, figure.indices).shortest).toBeGreaterThan(0.1);
  });
  it('an arm that would go into the skirt stops when it touches it', () => {
    const pose = take('shoulder', 'hand'), turn: Vec3 = [0, 25 * DEG, 0], whole = pose.allowed(turn).turn;
    expect(pose.through(pose.bent(whole, pose.reach(whole, null)))).toBe(true);
    const { stopped, positions, turn: now } = pose.free(whole, null);
    expect(stopped).toBe(true);
    expect(Math.hypot(...now)).toBeGreaterThan(0);
    expect(deep(positions)).toEqual([]);
  });
  it('the end comes to where it is dragged, and nothing asked is nothing done', () => {
    const pose = take('shoulder', 'hand'), to: Vec3 = [42, -4, 52], { turn, held } = pose.towards(to, [0, 0, 0], null), softMm = pose.reach(turn, null), hinge = pose.centre.map((c, d) => c + (pose.along[d]! * softMm) / 2) as Vec3, is = pose.placed(pose.end, turn, softMm);
    expect(held).toBe(false);
    const a = is.map((c, d) => c - hinge[d]!), b = to.map((c, d) => c - hinge[d]!);
    expect(a.reduce((s, c, d) => s + c * b[d]!, 0) / Math.hypot(...a) / Math.hypot(...b)).toBeGreaterThan(0.999);
    expect(pose.bent([0, 0, 0], 8)).toEqual(figure.positions);
  });
  it('every softness counts, also at a short neck', () => {
    for (const [from, to] of [['neck', 'crown'], ['shoulder', 'hand']] as const) {
      const pose = take(from, to), reach = [0, 0.25, 0.5, 0.75, 1].map((soft) => pose.reach([0, 0, 0], soft));
      reach.slice(1).forEach((mm, i) => expect(mm - reach[i]!).toBeGreaterThan(0.2));
      expect(pose.reach([0, 0, 0], pose.usualSoft())).toBeCloseTo(pose.reach([0, 0, 0], null), 9);
    }
  });
  it('its bend and its turn about its own length are told apart', () => {
    const pose = take('neck', 'crown'), bent: Vec3 = pose.parts([0.3, 0.1, 0]).bend, { bend: b, about } = pose.parts(pose.whole(bent, 0.7));
    expect(about).toBeCloseTo(0.7, 6);
    b.forEach((c, i) => expect(c).toBeCloseTo(bent[i]!, 6));
  });
});
