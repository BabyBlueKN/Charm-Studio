import { beforeAll, describe, expect, it } from 'vitest';
import { poseDefaults } from '@charm-studio/defaults';
import { checkMesh, crossings, loadEngine, neighboursOf, Pose, PoseJoint, shareAt, poseFacts, shortestTurn, thenTurned, turned, whatHolds, type Engine, type TriMesh, type Vec3 } from '../src';
import { skinMoves, skinTurns, softSkin, SKIN_STEPS } from '../src/softSkin';
import { Inside } from '../src/loosePieces';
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
const clickedAt = (mesh: PoseFigure, at: Vec3): number => mesh.indices[3 * clicked(mesh, at).triangle]!;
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
      if (z < 38 && Math.hypot(x, y) < 18.05 && x < 16) { skirt++; expect(by).toBe(0); }
    }
    expect(hand).toBeGreaterThan(50);
    expect(skirt).toBeGreaterThan(500);
  });
  it('a head goes whole: it keeps its shape to a thousandth of a millimeter', () => {
    const pose = take('neck', 'crown'), { after } = bend(pose, [0, 0, 60 * DEG]), eyes = [...figure.colours.keys()].filter((v) => figure.colours[v]![0] === 0.1);
    expect(eyes.length).toBeGreaterThan(10);
    for (const v of eyes) expect(Math.hypot(...where(v, after).map((c, d) => c - where(eyes[0]!, after)[d]!))).toBeCloseTo(Math.hypot(...where(v).map((c, d) => c - where(eyes[0]!)[d]!)), 3);
  });
  /** The figure with more pieces in the same mesh: each a ball, or the figure again beside it. */
  type Thing = { at: Vec3; r: number } | { bar: [Vec3, Vec3]; r: number } | { beside: number };
  const worn = (base: PoseFigure, ...more: Thing[]): PoseFigure => {
    const p = [...base.positions], x = [...base.indices];
    for (const m of more) {
      const M = engine.Manifold, g = 'at' in m ? M.sphere(m.r, 24).translate(m.at).getMesh() : 'bar' in m ? M.hull(m.bar.map((q) => M.sphere(m.r, 24).translate(q))).getMesh() : null, n = p.length / 3, q = g ? g.vertProperties : base.positions;
      for (let i = 0; i < q.length; i++) p.push(q[i]! + ('beside' in m && i % 3 === 0 ? m.beside : 0));
      for (const v of g ? g.triVerts : base.indices) x.push(v + n);
    }
    return { positions: Float32Array.from(p), indices: Uint32Array.from(x), colours: [] };
  };
  const withMore = (...more: Thing[]): PoseFigure => worn(figure, ...more);
  const ends = (mesh: PoseFigure, from: number): Vec3[] => Array.from({ length: mesh.positions.length / 3 - from }, (_, i) => where(from + i, mesh.positions));
  it('a second figure in the same file stays where it is; a button goes along, and what lies on the button as well', () => {
    const n = figure.positions.length / 3, two = withMore({ beside: 80 }), turn: Vec3 = [0, -1, 0], { after } = bend(take('shoulder', 'hand', two), turn, null, two);
    expect(ends({ ...two, positions: after }, n)).toEqual(ends(two, n));
    // On the back of the hand, half in it, and a smaller one on that, clear of the hand.
    const worn = withMore({ at: [25, -4.2, 33.5], r: 1.5 }, { at: [25, -6.6, 33.5], r: 1 }), moved = bend(take('shoulder', 'hand', worn), turn, null, worn).after;
    for (const v of [n, n + 40, worn.positions.length / 3 - 1]) expect(Math.hypot(...where(v, moved).map((c, d) => c - where(v, worn.positions)[d]!))).toBeGreaterThan(5);
  });
  /** How far the points of the first loose piece go when this is turned, least and most, and how many pieces are named. */
  const goes = (mesh: PoseFigure, from: keyof typeof PLACES, to: keyof typeof PLACES, turn: Vec3): [number, number, number] => {
    const pose = take(from, to, mesh), { after } = bend(pose, turn, null, mesh), n = figure.positions.length / 3, far = ends(mesh, n).map((q, i) => Math.hypot(...where(n + i, after).map((c, d) => c - q[d]!)));
    return [Math.min(...far), Math.max(...far), pose.left.length];
  };
  it('a thing that hangs in the air beside the hand goes along; one that stands on the plate stays and is named, and so is a second figure close by', () => {
    const up: Vec3 = [0, -0.6, 0];
    // 1.3 mm off the hand, and a small one that hangs on it, far from the hand.
    const held = goes(withMore({ at: [25, -7.5, 33.5], r: 2 }, { at: [25, -11, 33.5], r: 1.6 }), 'shoulder', 'hand', up);
    expect(held[0]).toBeGreaterThan(3);
    expect(held[2]).toBe(0);
    expect(goes(withMore({ bar: [[32, 0, 1], [32, 0, 40]], r: 1 }), 'shoulder', 'hand', up)).toEqual([0, 0, 1]);
    expect(goes(withMore({ beside: 60 }), 'shoulder', 'hand', up)).toEqual([0, 0, 1]);
    expect(goes(withMore({ beside: 80 }), 'shoulder', 'hand', up)).toEqual([0, 0, 0]);
  }, 60_000);
  it('a braid of its own that hangs from the head along the back goes with the head, and one that is fixed to the back stays', () => {
    const turn: Vec3 = [0, 0, 0.3], from = goes(withMore({ bar: [[0, 20.5, 80], [0, 14, 44]], r: 2 }), 'neck', 'crown', turn);
    expect(from[0]).toBeGreaterThan(2);
    expect(from[2]).toBe(0);
    expect(goes(withMore({ bar: [[0, 23.5, 80], [0, 9, 44]], r: 2 }), 'neck', 'crown', turn).slice(0, 2)).toEqual([0, 0]);
  }, 60_000);
  it('what lies on a named piece is named with it, and a small thing does not carry a large one', () => {
    const n = figure.positions.length / 3, far = (mesh: PoseFigure, pose: Pose, v: number): number => { const turn: Vec3 = [0, 0, 0.3], after = pose.bent(turn, pose.reach(turn, null)); return Math.hypot(...where(v, after).map((c, d) => c - where(v, mesh.positions)[d]!)); };
    // A pole from the plate up to the back of the head, and a ball on its other side.
    const pole = withMore({ bar: [[0, 20.9, 3], [0, 20.9, 78]], r: 2 }, { at: [0, 25, 70], r: 2.4 }), a = take('neck', 'crown', pole);
    expect(a.left).toHaveLength(2);
    expect(far(pole, a, n)).toBe(0);
    // A ball on the head goes along; a bar longer than the head, which touches only that ball, does not.
    const worn = withMore({ at: [0, 8, 102], r: 5 }, { bar: [[-60, 8, 108.5], [60, 8, 108.5]], r: 2 }), b = take('neck', 'crown', worn);
    expect(far(worn, b, n)).toBeGreaterThan(1);
    expect(far(worn, b, worn.positions.length / 3 - 1)).toBe(0);
    // Nor do beads on that bar, far from the head.
    const beads = [-50, -40, 40, 50].map((x) => ({ at: [x, 8, 111.4] as Vec3, r: 1.5 })), strung = withMore({ at: [0, 8, 102], r: 5 }, { bar: [[-60, 8, 108.5], [60, 8, 108.5]], r: 2 }, ...beads), c = take('neck', 'crown', strung);
    expect(far(strung, c, strung.positions.length / 3 - 1)).toBe(0);
    // A bar as long that lies on the head itself goes along, also when it is full of beads.
    const top = figure.positions.reduce((m, v, i) => (i % 3 === 2 ? Math.max(m, v) : m), 0), many = Array.from({ length: 23 }, (_, i) => ({ at: [-55 + 5 * i, 8, top + 5.4] as Vec3, r: 1.5 })), on = withMore({ bar: [[-60, 8, top + 2], [60, 8, top + 2]], r: 2 }, ...many), d = take('neck', 'crown', on);
    expect(d.left).toEqual([]);
    expect(far(on, d, n)).toBeGreaterThan(1);
    expect(far(on, d, on.positions.length / 3 - 1)).toBeGreaterThan(1);
  }, 60_000);
  it('of many small pieces each one is looked at, and what comes under an open sheet is not swallowed', () => {
    const ball = (at: Vec3, r: number) => { const g = engine.Manifold.sphere(r, 16).translate(at).getMesh(); return { p: [...g.vertProperties], x: [...g.triVerts] }; };
    const all = (...parts: { p: number[]; x: number[] }[]) => { const p: number[] = [], x: number[] = []; for (const q of parts) { const n = p.length / 3; p.push(...q.p); x.push(...q.x.map((v) => v + n)); } return { positions: Float32Array.from(p), indices: Uint32Array.from(x) }; };
    // The last of 200 grains goes into the large ball.
    const grains = (last: Vec3) => all(ball([0, 0, 0], 10), ...Array.from({ length: 199 }, (_, i) => ball([20 + (i % 20), Math.floor(i / 20), 0], 0.3)), ball(last, 0.3)), before = grains([0, 0, 14]), inside = (m: TriMesh) => new Inside(m.positions, m.indices, neighboursOf(m.indices, m.positions.length / 3));
    expect(inside(before).swallows(grains([0, 0, 11]).positions)).toBe(false);
    expect(inside(before).swallows(grains([0, 0, 6]).positions)).toBe(true);
    const under = (x: number) => all({ p: [-8, -8, 5, 8, -8, 5, 8, 8, 5, -8, 8, 5], x: [0, 1, 2, 0, 2, 3] }, ball([x, 0, 0], 1)), cape = under(20);
    expect(inside(cape).swallows(under(0.1).positions)).toBe(false);
  });
  it('an arm stops before it takes a piece of its own into itself, also when nothing crosses any more at the end', () => {
    const turn: Vec3 = [-1.1, 0, 0], plain = take('shoulder', 'hand'), { now, softMm } = bend(plain, turn), at = plain.placed([25, 0, 33.5], now, softMm), mesh = withMore({ at, r: 1 }), pose = take('shoulder', 'hand', mesh), made = pose.free(now, null);
    expect(plain.free(now, null).stopped).toBe(false);
    // All the way the ball is inside of the hand, and the skins do not cross.
    expect(deep(pose.bent(now, softMm), mesh)).toEqual([]);
    expect(made.stopped).toBe(true);
    expect(Math.hypot(...made.turn)).toBeLessThan(1.05);
    expect(Math.hypot(...made.turn)).toBeGreaterThan(0.3);
    expect(checkMesh(engine, { positions: made.positions, indices: mesh.indices }).issues.filter((i) => i.kind === 'overlapping-shells')).toEqual([]);
  }, 60_000);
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
  it('says where a hand has grown to the skirt, or that it is joined to another arm, and nothing where nothing holds it', () => {
    const stuck = poseFigure(engine, 1.2, true), both = poseFigure(engine, 1.2, 'hands'), held = (mesh: PoseFigure, a: Vec3, b: Vec3) => whatHolds(mesh, clicked(mesh, a), clicked(mesh, b), sizes);
    for (const from of ['shoulder', 'elbow'] as const) {
      // A bar goes from the hand, at 25, to the skirt, at about 13; the two hands in front lie on the skirt as well.
      for (const [mesh, end, at] of [[stuck, 'hand', [16, 0, 33]], [both, 'hands', [0, -19, 35]]] as const) {
        const by = held(mesh, PLACES[from], PLACES[end])!;
        expect(Math.hypot(...by.at.map((c, d) => c - at[d]!))).toBeLessThan(6);
        expect(by.limb).toBe(false);
      }
    }
    expect(held(figure, PLACES.shoulder, PLACES.hand)).toBeNull();
    const M = engine.Manifold, ball = (at: Vec3) => M.sphere(3, 48).translate(at), way: Vec3[] = [[10, 0, 34], [15, -14, 30], [0, -24, 28], [-15, -14, 30], [-10, 0, 34]];
    let all = M.cube([20, 12, 40], true).translate([0, 0, 20]);
    way.slice(1).forEach((at, i) => { all = all.add(M.hull([ball(way[i]!), ball(at)])); });
    const g = all.refineToLength(1.2).getMesh(), arms: PoseFigure = { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts), colours: [] }, by = held(arms, [15, -8, 34], [0, -27, 28])!;
    expect(by.limb).toBe(true);
    expect(by.at[1]).toBeLessThan(-26);
  });
  it('an arm that has grown to the skirt moves all the same and pulls the skirt along there; the rest stays', () => {
    const stuck = poseFigure(engine, 1.2, true), [from, to] = [clicked(stuck, PLACES.shoulder), clicked(stuck, PLACES.hand)], pose = Pose.held(stuck, from, to, sizes)!, turn: Vec3 = [0, -20 * DEG, 0];
    pose.allowed(turn).turn.forEach((c, d) => expect(c).toBeCloseTo(turn[d]!, 9));
    const { positions: after, stopped } = pose.free(turn, null), far = (v: number): number => Math.hypot(...where(v, after).map((c, d) => c - where(v, stuck.positions)[d]!)), all = [...Array(after.length / 3).keys()], near = (at: Vec3, mm: number): number[] => all.filter((v) => Math.hypot(...where(v, stuck.positions).map((c, d) => c - at[d]!)) < mm);
    expect(stopped).toBe(false);
    expect(deep(after, stuck)).toEqual([]);
    expect(Math.min(...near([25, 0, 33], 2.5).map(far))).toBeGreaterThan(4);
    // The skirt beside the bar goes some of the way; its other side, the head and the other arm do not move.
    const pulled = near([12.5, 3.6, 33], 1.5).map(far);
    expect(Math.max(...pulled)).toBeGreaterThan(1);
    for (const v of all) { const q = where(v, stuck.positions); if (q[0] < -6 || q[2] > 80) expect(where(v, after)).toEqual(q); }
  }, 60_000);
  it('a button on the hand of such an arm goes along, and one on the other side of the skirt stays', () => {
    const stuck = poseFigure(engine, 2, true), from = clicked(stuck, PLACES.shoulder), to = clicked(stuck, PLACES.hand), n = stuck.positions.length / 3, side = [...Array(n).keys()].map((v) => where(v, stuck.positions)).filter((q) => q[2] < 12 && q[2] > 8).reduce((a, b) => (b[0] < a[0] ? b : a));
    const mesh = worn(stuck, { at: to.at, r: 1.5 }, { at: side, r: 1.5 }), pose = Pose.held(mesh, from, to, sizes)!, turn: Vec3 = [0, -10 * DEG, 0], after = pose.bent(turn, pose.reach(turn, null)), far = (v: number): number => Math.hypot(...where(v, after).map((c, d) => c - where(v, mesh.positions)[d]!));
    expect(far(n)).toBeGreaterThan(2);
    expect(far(mesh.positions.length / 3 - 1)).toBe(0);
    expect(pose.left).toEqual([]);
  }, 60_000);
  it('it does not matter much where at the shoulder of such an arm the click is', () => {
    const stuck = poseFigure(engine, 2, true), hand = clicked(stuck, PLACES.hand);
    for (const at of [[17, -2.5, 58], [14, -3, 58], [17, -3, 61], [20, -3, 54], [14, -3, 50]] as Vec3[]) expect(Pose.held(stuck, clicked(stuck, at), hand, sizes), at.join()).not.toBeNull();
    // Where no short ring lies well across the way to the end, as on a curl that winds, one further off it does.
    const wound = { ...sizes.held, along: 0.999 };
    expect(Pose.held(stuck, clicked(stuck, PLACES.shoulder), hand, { ...sizes, held: wound })).not.toBeNull();
    expect(Pose.held(stuck, clicked(stuck, PLACES.shoulder), hand, { ...sizes, held: { ...wound, aslant: 0.999 } })).toBeNull();
  }, 60_000);
  it('a limb without room to move is refused also then, and two clicks on a wide thing do not make it a limb', () => {
    const joined = poseFigure(engine, 1.2, 'hands'), [from, to] = [clicked(joined, PLACES.shoulder), clicked(joined, [17.5, -4, 54])];
    expect(Pose.held(joined, from, clicked(joined, PLACES.hands), { ...sizes, held: { ...sizes.held, room: 5 } })).toBeNull();
    expect(whatHolds(joined, from, to, sizes)?.limb ?? false).toBe(false);
  }, 60_000);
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
    ['an arm up 30', 'shoulder', [0, -30, 0]],
    ['an arm up 60', 'shoulder', [0, -60, 0]],
    ['an arm up 80', 'shoulder', [0, -80, 0]],
    ['an arm forward 45', 'shoulder', [-45, 0, 0]],
    ['an arm up 60, by a click on the chest', 'chest', [0, -60, 0]],
  ] as const)('%s: the whole arm turns about a place in the body; closed, nowhere through itself, not pinched, the chest hardly moves', (name, from, by) => {
    const pose = take(from, 'hand'), turn = by.map((v) => v * DEG) as Vec3, { after, facts, now, held, softMm } = bend(pose, turn), shares = pose.shares(softMm);
    expect(pose.bodyMm).toBeGreaterThan(0);
    expect(held).toBe(false);
    now.forEach((v, d) => expect(v).toBeCloseTo(turn[d]!, 6));
    const left = narrowest(after, figure, shares, 8) / narrowest(figure.positions, figure, shares, 8);
    let chest = 0, stiff = 0;
    const middle: Vec3 = [11, 0, 60], down: Vec3 = [10, 0, -14], l = Math.hypot(...down);
    for (let v = 0; v < shares.length; v++) {
      const q = where(v), on = q.reduce((sum, c, d) => sum + ((c - middle[d]!) * down[d]!) / l, 0), aside = Math.hypot(...q.map((c, d) => c - middle[d]! - (on * down[d]!) / l));
      // The elbow and all beyond it keep their shape.
      if (on > 0.95 * l && on < 1.1 * l && aside < 5.6) { stiff++; expect(shares[v]).toBeGreaterThan(0.999); }
      if (Math.hypot(q[0] / 12, q[1] / 8, (q[2] - 52) / 13) < 1.005 && q[2] < 48 && q[2] > 40) chest = Math.max(chest, Math.hypot(...where(v, after).map((c, d) => c - q[d]!)));
    }
    if (process.env.POSE_FACTS) console.log(name, { ...facts, softMm, halfMm: pose.halfMm, narrowest: left, chest });
    expect(stiff).toBeGreaterThan(20);
    expect(chest).toBeLessThan(2.6);
    expect(left).toBeGreaterThan(0.92);
    expect(Math.abs(facts.volumeShare)).toBeLessThan(0.004);
    expect(facts.shortest).toBeGreaterThan(0.3);
    expect(facts.stretched).toBeLessThan(0.012);
    expect(deep(after)).toEqual([]);
    expect(pose.through(after)).toBe(false);
    expect(checkMesh(engine, { positions: after, indices: figure.indices })).toMatchObject({ ready: true, shells: 1, issues: [] });
  });
  it('a lifted arm stops before a notch comes on top of the shoulder, on the screen as in the exact shape', () => {
    const pose = take('shoulder', 'hand'), up = (deg: number) => pose.allowed([0, -deg * DEG, 0]);
    let deg = 0;
    while (deg < 170 && !up(deg + 1).held) deg++;
    expect(deg).toBeGreaterThan(74);
    expect(deg).toBeLessThan(95);
    expect(up(deg + 5).turn[1]).toBeCloseTo(-deg * DEG, 0);
    // What the screen goes by, without the model, stops at the same place.
    expect(new PoseJoint(sizes, structuredClone(pose.facts())).allowed([0, -130 * DEG, 0])).toEqual(up(130));
  });
  it('stiffer, softer and turned about its own length an arm stops before a notch as well', () => {
    const pose = take('shoulder', 'hand'), { positions: p, indices: x } = figure, usual = pose.allowed([0, -130 * DEG, 0]).turn[1];
    /** The skin that is squeezed to less than half, mm2. */
    const squeezed = (q: Float32Array): number => {
      let mm2 = 0;
      for (let t = 0; t < x.length; t += 3) {
        const [e, f, g, h] = [p, q].flatMap((o) => [1, 2].map((k) => where(x[t + k]!, o).map((v, d) => v - where(x[t]!, o)[d]!) as Vec3)) as [Vec3, Vec3, Vec3, Vec3], by = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], ee = by(e, e), ef = by(e, f), ff = by(f, f), det = ee * ff - ef * ef;
        if (det < 1e-6 * ee * ff) continue;
        const half = (ff * by(g, g) - 2 * ef * by(g, h) + ee * by(h, h)) / det / 2, all = (by(g, g) * by(h, h) - by(g, h) ** 2) / det;
        if (half - Math.sqrt(Math.max(0, half * half - all)) < 0.25) mm2 += Math.sqrt(det) / 2;
      }
      return mm2;
    }, most = sizes.root.notch * pose.halfMm ** 2;
    const stops: number[] = [];
    for (const soft of [0, 0.4, 1]) {
      const screen = new PoseJoint(sizes, structuredClone(pose.facts()));
      screen.takeStops(pose.settle(soft));
      for (const [bend, about] of [[[0, -130 * DEG, 0], 0], [[-130 * DEG, 0, 0], 0], [[-130 * DEG, 0, 0], 60 * DEG], [[0, -130 * DEG, 0], -45 * DEG]] as [Vec3, number][]) {
        const asked = pose.whole(pose.parts(bend).bend, about), { turn, held } = pose.allowed(asked);
        expect(squeezed(pose.bent(turn, pose.reach(turn, soft))), `${soft}, ${bend}, ${about}`).toBeLessThan(1.5 * most);
        expect(screen.allowed(asked)).toEqual({ turn, held });
      }
      stops.push(-pose.allowed([0, -130 * DEG, 0]).turn[1]);
    }
    // Stiff it stops sooner, and it comes back to what it was.
    expect(stops[0]!).toBeLessThan(-usual - 5 * DEG);
    pose.settle(null);
    expect(pose.allowed([0, -130 * DEG, 0]).turn[1]).toBe(usual);
  });
  it('turned about its own length a limb keeps its lift: the turn stops, and on the way back the lift is still there', () => {
    const pose = take('shoulder', 'hand'), lift = (turn: Vec3): number => Math.hypot(...pose.parts(turn).bend) / DEG;
    for (const start of [[0, -58 * DEG, 0], [-30 * DEG, 0, 0], [0, 0, 0]] as Vec3[]) for (const to of [120, -120]) {
      const own = pose.parts(start).about / DEG;
      let now = start, stopped = false;
      const go = (deg: number): void => { const next = pose.turnedTo(now, deg * DEG); expect(lift(next.turn), `${start}, ${deg}`).toBeCloseTo(lift(start), 1); expect(pose.allowed(next.turn).turn.every((v, d) => Math.abs(v - next.turn[d]!) < 1e-3)).toBe(true); stopped ||= next.held; now = next.turn; };
      for (let deg = 0; Math.abs(deg) <= 120; deg += to / 8) go(deg);
      // An arm this high cannot be turned all the way; one that hangs can.
      expect(stopped, `${start}, ${to}`).toBe(start.some((v) => v !== 0));
      for (let deg = to; deg * to > 0; deg -= to / 8) go(deg);
      go(own);
      now.forEach((v, d) => expect(v).toBeCloseTo(start[d]!, 3));
      // In one go it comes to the same place.
      expect(pose.parts(pose.turnedTo(start, to * DEG).turn).about / DEG).toBeCloseTo(pose.parts([to / 8, to / 4, to / 2, to].reduce<Vec3>((t, deg) => pose.turnedTo(t, deg * DEG).turn, start)).about / DEG, 0);
    }
  });
  it('the skin of a shoulder is the best fit of its turned edges, and a joint that turns whole is only turned', () => {
    const pose = take('shoulder', 'hand'), softMm = pose.reach([0, 0, 0], null), share = pose.shares(softMm).map(shareAt), { positions: p, indices: x } = figure, turn: Vec3 = [0.2, -1, 0.3], after = pose.bent(turn, softMm);
    // At each point the pulls of all its edges, each turned by its own share, cancel out.
    const pulls = new Map<number, Vec3>(), all = new Map<number, number>(), sides = new Map<string, number>();
    for (let t = 0; t < x.length; t += 3) for (let k = 0; k < 3; k++) {
      const [a, b, c] = [x[t + k]!, x[t + ((k + 1) % 3)]!, x[t + ((k + 2) % 3)]!], u = where(a).map((v, d) => v - where(c)[d]!) as Vec3, v = where(b).map((w, d) => w - where(c)[d]!) as Vec3, along = u.reduce((s, w, d) => s + w * v[d]!, 0), l = Math.hypot(...u) * Math.hypot(...v), key = [Math.min(a, b), Math.max(a, b)].join();
      sides.set(key, (sides.get(key) ?? 0) + along / Math.sqrt(Math.max(1e-18, l * l - along * along)) / 2);
    }
    for (const [key, cot] of sides) {
      const [a, b] = key.split(',').map(Number) as [number, number], s = ((share[a]! + share[b]!) / 2) * SKIN_STEPS, i = Math.min(SKIN_STEPS - 1, Math.floor(s)), e = where(a).map((v, d) => v - where(b)[d]!) as Vec3, w = Math.min(20, Math.max(0.05, cot));
      if (!(share[a]! > 0 && share[a]! < 1) && !(share[b]! > 0 && share[b]! < 1)) continue;
      const [e0, e1] = [i, i + 1].map((k) => turned(turn.map((q) => (q * k) / SKIN_STEPS) as Vec3, e)) as [Vec3, Vec3], by = where(a, after).map((v, d) => w * (v - where(b, after)[d]! - (e0[d]! * (1 - s + i) + e1[d]! * (s - i)))) as Vec3;
      for (const [v, sign] of [[a, 1], [b, -1]] as const) { pulls.set(v, (pulls.get(v) ?? [0, 0, 0]).map((q, d) => q + sign * by[d]!) as Vec3); all.set(v, (all.get(v) ?? 0) + w); }
    }
    let soft = 0;
    for (const [v, by] of pulls) if (share[v]! > 0 && share[v]! < 1) { soft++; expect(Math.hypot(...by) / all.get(v)!).toBeLessThan(0.005); }
    expect(soft).toBeGreaterThan(300);
    const same = softSkin(figure, new Float32Array(p.length / 3).fill(0.6), [1, 2, 3]), by = skinTurns(turn), third = turn.map((v) => 0.6 * v) as Vec3;
    // Nothing holds it, so it is turned as a whole, wherever it is then.
    const [m, n] = [0, 200].map((i) => { const v = same.points[i]!, to = skinMoves(same, by, i); return where(v).map((c, d) => c + to[d]!) as Vec3; }) as [Vec3, Vec3], was = turned(third, where(same.points[200]!).map((c, d) => c - where(same.points[0]!)[d]!) as Vec3);
    n.forEach((c, d) => expect(c - m[d]!).toBeCloseTo(was[d]!, 3));
  });
  it.each([[-30, 0.95], [-60, 0.95], [30, 0.95]])('a leg with the other beside it bends below the hip (%s degrees): no narrow fold, and the other leg stays to the last bit', (deg, narrow) => {
    const pose = take('trouserHip', 'trouserFoot', trousers), { after, held, softMm, facts } = bend(pose, [deg * DEG, 0, 0], null, trousers), shares = pose.shares(softMm);
    expect(pose.bodyMm).toBe(0);
    expect(held).toBe(false);
    expect(narrowest(after, trousers, shares, 8) / narrowest(trousers.positions, trousers, shares, 8)).toBeGreaterThan(narrow);
    expect(Math.abs(facts.volumeShare)).toBeLessThan(0.001);
    expect(facts.shortest).toBeGreaterThan(0.3);
    expect(deep(after, trousers)).toEqual([]);
    for (let v = 0; v < shares.length; v++) if (where(v, trousers.positions)[0] < -0.5) expect(where(v, after)).toEqual(where(v, trousers.positions));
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
  it.each([[[0, 16, 44]], [[0, -14, 52]]] as const)('a limb that turns back over its own root, to %s: the ring looks towards its end along the limb, not through the air', (tip) => {
    const M = engine.Manifold, ball = (at: Vec3) => M.sphere(3.5, 48).translate(at), way: Vec3[] = [[0, 6, 12], [0, 24, 12], [0, 34, 18], [0, 37, 28], [0, 33, 38], [0, 24, 44], [...tip]];
    let all = M.cube([40, 16, 40], true).translate([0, 0, 20]);
    way.slice(1).forEach((at, i) => { all = all.add(M.hull([ball(way[i]!), ball(at)])); });
    const g = all.refineToLength(1.2).getMesh(), mesh: PoseFigure = { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts), colours: [] };
    const r = Pose.between(mesh, clicked(mesh, [0, 20, 8.5]), clicked(mesh, [tip[0], tip[1], tip[2] + 3.5]), sizes);
    if ('why' in r) throw new Error(r.why);
    expect(r.pose.along[1]).toBeGreaterThan(0.9);
    const { after } = bend(r.pose, [0, 0, 15 * DEG], null, mesh), end = clickedAt(mesh, [tip[0], tip[1], tip[2] + 3.5]);
    expect(Math.hypot(...where(end, after).map((c, d) => c - where(end, mesh.positions)[d]!))).toBeGreaterThan(0.5);
    for (let v = 0; v < after.length / 3; v++) { const q = where(v, mesh.positions); if (q[1] < 8.001 && q[2] < 40.001) expect(where(v, after)).toEqual(q); }
  });
});
