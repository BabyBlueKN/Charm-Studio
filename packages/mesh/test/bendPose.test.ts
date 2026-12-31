import { beforeAll, describe, expect, it } from 'vitest';
import { poseDefaults } from '@charm-studio/defaults';
import { checkMesh, crossings, loadEngine, Pose, poseFacts, shortestTurn, thenTurned, turned, type Engine, type Vec3 } from '../src';
import { clicked, narrowest, PLACES, poseFigure, type PoseFigure } from './poseFigure';

const { sizes } = poseDefaults, DEG = Math.PI / 180;
let engine: Engine, figure: PoseFigure, trousers: PoseFigure;
beforeAll(async () => { engine = await loadEngine(); figure = poseFigure(engine); trousers = poseFigure(engine, 1.2, 'trousers'); });
const take = (from: keyof typeof PLACES, to: keyof typeof PLACES, mesh = figure): Pose => {
  const r = Pose.between(mesh, clicked(mesh, PLACES[from]), clicked(mesh, PLACES[to]), sizes);
  if ('why' in r) throw new Error(`${from} to ${to}: ${r.why}`);
  return r.pose;
};
const clickedPoint = (mesh: PoseFigure, at: keyof typeof PLACES): number => mesh.indices[3 * clicked(mesh, PLACES[at]).triangle]!;
const where = (v: number, p = figure.positions): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
/** The rounding of a file leaves crossings of a billionth of a millimetre in the figure itself. */
const deep = (p: Float32Array, mesh = figure) => crossings(p, mesh.indices).filter((c) => c.depthMm > 1e-4);
function bend(pose: Pose, turn: Vec3, soft: number | null = null, mesh = figure) {
  const { turn: now, held } = pose.allowed(turn), softMm = pose.reach(now, soft), after = pose.bent(now, softMm);
  return { after, held, now, softMm, facts: poseFacts(mesh.positions, after, mesh.indices) };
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
    ['an arm bent', 'elbow', 'hand', [0, -50 * DEG, 0]],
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
    const pose = take('shoulder', 'hand'), to: Vec3 = [42, -4, 52], { turn, held } = pose.towards(to, [0, 0, 0], null), softMm = pose.reach(turn, null), hinge = pose.hinge(softMm), is = pose.placed(pose.end, turn, softMm);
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

describe('a shoulder and a hip', () => {
  it.each([
    ['an arm up 30', 'dress', 'shoulder', 'hand', [0, -30, 0], 0.9],
    ['an arm up 60', 'dress', 'shoulder', 'hand', [0, -60, 0], 0.85],
    ['an arm up 90', 'dress', 'shoulder', 'hand', [0, -90, 0], 0.85],
    ['an arm up 60, by a click on the chest', 'dress', 'chest', 'hand', [0, -60, 0], 0.7],
    ['a leg forward 30', 'trousers', 'trouserHip', 'trouserFoot', [-30, 0, 0], 0.85],
    ['a leg forward 60', 'trousers', 'trouserHip', 'trouserFoot', [-60, 0, 0], 0.85],
    ['a leg back 30', 'trousers', 'trouserHip', 'trouserFoot', [30, 0, 0], 0.8],
  ] as const)('%s: the whole limb turns about a place in the body; closed, nowhere through itself, not pinched', (name, what, from, to, by, narrow) => {
    const mesh = what === 'dress' ? figure : trousers, pose = take(from, to, mesh), turn = by.map((v) => v * DEG) as Vec3, { after, facts, now, held, softMm } = bend(pose, turn, null, mesh), shares = pose.shares(softMm);
    expect(pose.bodyMm).toBeGreaterThan(0);
    expect(held).toBe(false);
    now.forEach((v, d) => expect(v).toBeCloseTo(turn[d]!, 6));
    const left = narrowest(after, mesh, shares, 8) / narrowest(mesh.positions, mesh, shares, 8);
    if (process.env.POSE_FACTS) console.log(name, { ...facts, softMm, halfMm: pose.halfMm, narrowest: left });
    expect(left).toBeGreaterThan(narrow);
    expect(Math.abs(facts.volumeShare)).toBeLessThan(0.006);
    expect(facts.longest).toBeLessThan(2.2);
    expect(facts.shortest).toBeGreaterThan(0.3);
    expect(deep(after, mesh)).toEqual([]);
    expect(pose.through(after)).toBe(false);
    expect(checkMesh(engine, { positions: after, indices: mesh.indices })).toMatchObject({ ready: true, shells: 1, issues: [] });
    // The elbow or the knee and all beyond it keep their shape; every place keeps how far it is from the middle of the socket.
    const [middle, joint] = what === 'dress' ? [[11, 0, 60], [21, 0, 46]] as const : [[6.6, 0, 34], [6.6, 0, 16]] as const, down = joint.map((c, d) => c - middle[d]!), l = Math.hypot(...down);
    let stiff = 0;
    for (let v = 0; v < shares.length; v++) {
      const q = where(v, mesh.positions), on = q.reduce((sum, c, d) => sum + ((c - middle[d]!) * down[d]!) / l, 0), aside = Math.hypot(...q.map((c, d) => c - middle[d]! - (on * down[d]!) / l));
      if (on > 0.95 * l && on < 1.1 * l && aside < 5.6) { stiff++; expect(shares[v]).toBeGreaterThan(0.999); }
      const r = (w: Vec3) => Math.hypot(w[0] - pose.centre[0], w[1] - pose.centre[1], w[2] - pose.centre[2]);
      if (Math.abs(r(where(v, after)) - r(q)) > 1e-3) throw new Error(`a place came nearer to the socket: ${q}`);
    }
    expect(stiff).toBeGreaterThan(20);
  });
  it('a click further down is an elbow or a knee: the limb above it stays', () => {
    for (const [mesh, from, to, x, z] of [[figure, 'elbow', 'hand', 14, 55.8], [trousers, 'trouserKnee', 'trouserFoot', 6.6, 28]] as const) {
      const pose = take(from, to, mesh), { after } = bend(pose, mesh === figure ? [0, -40 * DEG, 0] : [40 * DEG, 0, 0], null, mesh);
      let above = 0;
      expect(pose.bodyMm).toBe(0);
      for (let v = 0; v < after.length / 3; v++) { const q = where(v, mesh.positions); if (Math.hypot(q[0] - x, q[2] - z) < 2.5) { above++; expect(where(v, after)).toEqual(q); } }
      expect(above).toBeGreaterThan(5);
    }
  });
  it.each([0.8, 1.2, 2])('a leg under a skirt bends from the hem on, also by a click on the skirt, which stays (%s mm)', (edgeMm) => {
    const mesh = poseFigure(engine, edgeMm);
    for (const from of ['hip', 'skirt'] as const) {
      const pose = take(from, 'foot', mesh), { after } = bend(pose, [45 * DEG, 0, 0], null, mesh);
      expect(pose.bodyMm).toBe(0);
      expect(pose.halfMm).toBeLessThan(5.6);
      expect(Math.hypot(...where(clickedPoint(mesh, 'foot'), after).map((c, d) => c - where(clickedPoint(mesh, 'foot'), mesh.positions)[d]!))).toBeGreaterThan(5);
      for (let v = 0; v < after.length / 3; v++) { const q = where(v, mesh.positions); if (q[2] > 19.99) expect(where(v, after)).toEqual(q); }
      expect(deep(after, mesh)).toEqual([]);
    }
  });
  it('a tail that curls turns whole, and the flat back it comes out of stays', () => {
    const M = engine.Manifold, ball = (at: Vec3, r: number) => M.sphere(r, 48).translate(at), on = (i: number): Vec3 => { const a = (-150 + 24 * i) * DEG; return [0, 27 + 11 * Math.cos(a), 26 + 11 * Math.sin(a)]; };
    // A shell with a flat back, and a tail that comes out of it and goes round.
    let all = M.cube([40, 16, 44], true).translate([0, 0, 22]).add(M.hull([ball([0, 6, 17], 4), ball(on(1), 4)]));
    for (let i = 1; i < 10; i++) all = all.add(M.hull([ball(on(i), 4), ball(on(i + 1), 4)]));
    const g = all.refineToLength(1.2).getMesh(), mesh: PoseFigure = { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts), colours: [] };
    const r = Pose.between(mesh, clicked(mesh, [0, 9, 13.5]), clicked(mesh, on(10)), sizes);
    if ('why' in r) throw new Error(r.why);
    const { pose } = r, { now, after, facts } = bend(pose, [0, 0, 50 * DEG], null, mesh);
    expect(pose.bodyMm).toBe(0);
    expect(Math.hypot(...now)).toBeGreaterThan(49 * DEG);
    expect(facts.shortest).toBeGreaterThan(0.1);
    expect(deep(after, mesh)).toEqual([]);
    for (let v = 0; v < after.length / 3; v++) { const q = where(v, mesh.positions); if (q[1] < 8.001) expect(where(v, after)).toEqual(q); }
  });
  it('a click low on the head means the neck, not a cap of the head', () => {
    for (const at of [[0, -12, 73.5], [12, 0, 73.5], [0, -4.6, 67]] as Vec3[]) {
      const r = Pose.between(figure, clicked(figure, at), clicked(figure, [6, -8, 97]), sizes);
      if ('why' in r) throw new Error(r.why);
      const crown = [...figure.colours.keys()].filter((v) => where(v)[2] > 90), shares = r.pose.shares(r.pose.reach([0, 0, 0], null));
      expect(r.pose.centre[2]).toBeLessThan(72);
      for (const v of crown) expect(shares[v]).toBe(1);
    }
  });
  it('hair that hangs down close to the back gives way when the head turns, softly, and does not stop it', () => {
    const mesh = poseFigure(engine, 1.2, 'hair'), pose = take('neck', 'crown', mesh), turn = pose.along.map((v) => v * 20 * DEG) as Vec3, { now, after, facts } = bend(pose, turn, null, mesh);
    expect(pose.gives).toBe(true);
    expect(pose.usualSoft()).toBe(1);
    const { stopped } = pose.free(now, null);
    expect(stopped).toBe(false);
    expect(Math.hypot(...now)).toBeGreaterThan(19 * DEG);
    expect(facts.longest).toBeLessThan(1.7);
    expect(deep(after, mesh)).toEqual([]);
    expect(take('neck', 'crown').gives).toBe(false);
  });
  it('a click on a hand or a foot means the wrist or the ankle, not a cap of the fingers or the toes', () => {
    const between = (mesh: PoseFigure, a: Vec3, b: Vec3): Pose => { const r = Pose.between(mesh, clicked(mesh, a), clicked(mesh, b), sizes); if ('why' in r) throw new Error(r.why); return r.pose; };
    for (const z of [34, 36]) expect(between(figure, [29, 0, z], [25, 0, 29.3]).centre[2]).toBeGreaterThan(37);
    for (const y of [-2, -5]) expect(between(trousers, [6.6, y, 7.5], [6.6, -13, 3]).centre[1]).toBeGreaterThan(-7);
  });
  it('only a short piece of a lifted arm is soft, and more of it when the turn is wide', () => {
    const pose = take('shoulder', 'hand'), soft = (deg: number): number => { const { turn, held } = pose.allowed([0, -deg * DEG, 0]); expect(held).toBe(false); return (pose.table(turn, pose.reach(turn, null)).softMm - pose.bodyMm) / pose.halfMm; };
    expect(soft(30)).toBeLessThan(0.9);
    expect(soft(60)).toBeGreaterThan(0.9);
    expect(soft(90)).toBeGreaterThan(1.1);
  });
  it('a leg that goes forward at the hip leaves the other leg where it is, but for the skin right at its top', () => {
    const pose = take('trouserHip', 'trouserFoot', trousers);
    for (const [deg, most] of [[30, 0.2], [60, 1.3]] as const) {
      const { after } = bend(pose, [-deg * DEG, 0, 0], null, trousers);
      let by = 0;
      for (let v = 0; v < after.length / 3; v++) { const [x, y, z] = where(v, trousers.positions), now = where(v, after); if (x < -0.5 && z < 26) by = Math.max(by, Math.hypot(now[0] - x, now[1] - y, now[2] - z)); }
      expect(by).toBeLessThan(most);
    }
  });
});
