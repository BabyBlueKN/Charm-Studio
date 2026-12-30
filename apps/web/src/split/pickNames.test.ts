/** Choose by name (CX-56) once a figure was cut: every name that is offered takes something, whichever part it is on, with colours and without. */
import { beforeAll, describe, expect, it } from 'vitest';
import { connect, cutAtPlane, loadEngine, wholeFigure, type Engine, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { makeDoll } from '../../../../packages/mesh/test/doll';
import { facingOf, PickJob } from './pickJob';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); }, 60_000);
/** The names on both parts of a doll that was cut across its height or from side to side, and what each of them takes. */
function named(look: 'tall' | 'round', axis: 0 | 2, share: number, painted: boolean) {
  const { mesh, rgb } = makeDoll(engine, look, { edgeMm: 2.4 }), at = mesh.positions.filter((_, i) => i % 3 === axis), low = at.reduce((a, b) => Math.min(a, b)), high = at.reduce((a, b) => Math.max(a, b));
  const normal: Vec3 = axis ? [0, 0, 1] : [1, 0, 0], point: Vec3 = axis ? [0, 0, low + share * (high - low)] : [low + share * (high - low), 0, 0];
  return cutAtPlane(engine, mesh, { normal, point }).parts.map(({ mesh: m }) => {
    const source = m.source!, part = { ...connect(m), source }, colours = new Uint8Array(3 * source.length);
    source.forEach((s, t) => { if (s >= 0) colours.set(painted ? rgb.subarray(3 * s, 3 * s + 3) : [200, 160, 40], 3 * t); });
    expect(source.some((s) => s < 0)).toBe(true);
    const job = new PickJob(part, colours, wholeFigure(mesh, facingOf(mesh, painted ? rgb : null)));
    return job.names().map(({ name, triangle }) => { const { reason, loop, areas } = job.pick({ points: [{ triangle, out: false }], strokes: [] }); return { name, face: source[triangle]! < 0, reason, line: (loop?.length ?? 0) > 5, areas: areas.length }; });
  });
}
describe('names on the parts of a cut figure', () => {
  it.each([['tall', 2, 0.5], ['tall', 0, 0.5], ['round', 2, 0.5], ['round', 2, 0.25]] as const)('%s, cut along %s at %s: each takes what it says', (look, axis, share) => {
    for (const painted of [true, false]) for (const part of named(look, axis, share, painted)) for (const { name, ...is } of part) expect({ name, ...is }).toEqual({ name, face: false, reason: null, line: true, areas: 1 });
  }, 120_000);
  it.each([0.25, 0.5])('the head, the eyes and the arms keep their names where the cut went through the figure at %s', (share) => {
    const list = [named('tall', 2, share, true), named('tall', 2, share, false)].map((parts) => parts.flat().map((n) => n.name));
    expect(list[0]).toEqual(expect.arrayContaining(['Face', 'Hair', 'Left eye', 'Right eye', 'Arms', 'Left sleeve', 'Right sleeve']));
    // In one colour there are no eyes to tell a head from the top of long hair, and the rest of the skirt, open below, is no leg.
    expect(list[1]!.filter((n) => /^(Head|Face)| (leg|arm|claw|eye|foot)/i.test(n))).toEqual([]);
  }, 120_000);
});

/** A bear of balls and rods, 123 mm tall, that looks to -y: 0 is the middle of its body. Its arms go out level at the height of its waist. `spots`: small ones as light as its claws. */
function bear(edgeMm: number, spots: readonly Vec3[] = []): { mesh: TriMesh & { source: Int32Array }; rgb: Uint8Array } {
  const M = engine.Manifold, ball = (at: Vec3, r: number) => M.sphere(r, 48).translate(at), rod = (a: Vec3, b: Vec3, r: number) => M.hull([ball(a, r), ball(b, r)]), sides = [-1, 1];
  const eyes = sides.map((s): Vec3 => [s * 9, -20.5, 43]), claws = sides.flatMap((s) => [-6, 0, 6].map((x): Vec3 => [s * 22 + x, -18, -53]));
  const m = M.union([ball([0, 0, 0], 30), ball([0, -2, 38], 23), ...sides.map((s) => ball([s * 15, 0, 58], 7)), rod([0, 20, -10], [0, 56, 4], 7), ...sides.flatMap((s) => [rod([s * 22, 0, 6], [s * 56, -2, 17], 8), rod([s * 14, -4, -18], [s * 22, -10, -48], 10)]), ...claws.map((c) => ball(c, 3)), ...eyes.map((e) => ball(e, 4))].concat(spots.map((q) => ball(q, 2)))).refineToLength(edgeMm).getMesh();
  const mesh = connect({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) }), near = (q: Vec3, at: Vec3, r: number): boolean => Math.hypot(q[0] - at[0], q[1] - at[1], q[2] - at[2]) < r + 0.15;
  const rgb = Uint8Array.from(Array.from(mesh.source, (_, t) => {
    const q = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + mesh.positions[3 * mesh.indices[3 * t + c]! + k]! / 3, 0)) as Vec3;
    return eyes.some((e) => near(q, e, 4)) ? [25, 25, 30] : claws.some((c) => near(q, c, 3)) || spots.some((c) => near(q, c, 2)) ? [247, 242, 224] : [242, 158, 64];
  }).flat());
  return { mesh, rgb };
}
describe('names that fit on the parts of a cut bear', () => {
  let toy: ReturnType<typeof bear>;
  beforeAll(() => { toy = bear(2.4); });
  /** The names on each part, from the lowest up or from its right to its left. */
  function after(axis: 0 | 1 | 2 | null, at = 0, { mesh, rgb } = toy): string[][] {
    const normal = [0, 1, 2].map((k) => (k === axis ? 1 : 0)) as unknown as Vec3, point = normal.map((v) => v * at) as unknown as Vec3;
    const parts = axis === null ? [mesh] : cutAtPlane(engine, mesh, { normal, point }).parts.map(({ mesh: m }) => ({ ...connect(m), source: m.source! })), low = (m: TriMesh): number => m.positions.reduce((a, v, i) => (i % 3 === axis ? Math.min(a, v) : a), Infinity);
    return parts.sort((a, b) => low(a) - low(b)).map((m) => {
      const colours = new Uint8Array(3 * m.source.length);
      m.source.forEach((s, t) => { if (s >= 0) colours.set(rgb.subarray(3 * s, 3 * s + 3), 3 * t); });
      const job = new PickJob(m, colours, axis === null ? undefined : wholeFigure(mesh, facingOf(mesh, rgb))), names = job.names().map((n) => n.name);
      expect(new Set(names).size).toBe(names.length);
      return names;
    });
  }
  const CLAWS = (side: string): string[] => [1, 2, 3].map((k) => `${side} claw ${k}`);
  it('whole: a spot where an arm begins is no claw', () => {
    const [names] = after(null, 0, bear(2.4, [[-37, -8, 11]]));
    expect(names).toEqual(expect.arrayContaining(['Head', 'Left arm', 'Right arm', 'Left leg', 'Right leg', 'Tail', 'Left eye', 'Right eye', ...CLAWS('Left'), ...CLAWS('Right')]));
    expect(names!.filter((n) => /claw/.test(n))).toHaveLength(6);
  }, 120_000);
  it('cut above the legs: what is left of them on the upper part is no leg, and its head and arms stay what they are', () => {
    const upper = after(2, -21).at(-1)!;
    expect(upper).toEqual(expect.arrayContaining(['Head', 'Left arm', 'Right arm', 'Left eye', 'Right eye']));
    expect(upper.filter((n) => / leg|claw/.test(n))).toEqual([]);
  }, 120_000);
  it('cut at the neck: the ears on the upper part are no arms, they have a colour and a place', () => {
    const [body, ...rest] = after(2, 30), head = rest.find((l) => l.includes('Left eye'))!;
    // Not both arms on every cut: which limbs are found on a part changes a little with it.
    expect(body).toEqual(expect.arrayContaining(['Left leg', 'Right leg', 'Tail', ...CLAWS('Left'), ...CLAWS('Right')]));
    expect(body!.some((n) => / arm$/.test(n))).toBe(true);
    expect(body!.filter((n) => /Head| eye|Mouth/.test(n))).toEqual([]);
    expect(head).toEqual(expect.arrayContaining(['Left eye', 'Right eye', 'Orange, left', 'Orange, right']));
    expect(head.filter((n) => / arm| leg|Tail|claw/.test(n))).toEqual([]);
  }, 120_000);
  // Its body has no eyes: which side is its left is known from the whole bear only.
  it.each([['front', (x: number, y: number) => [x, y]], ['back', (x: number, y: number) => [-x, -y]], ['side', (x: number, y: number) => [-y, x]]] as const)('turned to face the %s and cut at the neck or above the legs: left stays left', (_, turn) => {
    const { mesh: { positions: p, indices: x, source }, rgb } = toy, positions = p.slice();
    for (let i = 0; i < p.length; i += 3) positions.set(turn(p[i]!, p[i + 1]!), i);
    const mesh = { positions, indices: x, source }, whole = wholeFigure(mesh, facingOf(mesh, rgb)), all: string[] = [];
    for (const z of [30, -21]) for (const { mesh: m } of cutAtPlane(engine, mesh, { normal: [0, 0, 1], point: [0, 0, z] }).parts) {
      const from = m.source!, colours = new Uint8Array(3 * from.length);
      from.forEach((s, t) => { if (s >= 0) colours.set(rgb.subarray(3 * s, 3 * s + 3), 3 * t); });
      for (const { name, triangle } of new PickJob({ ...connect(m), source: from }, colours, whole).names()) {
        // On the bear as it was, that looks to -y, its left is at +x.
        if (/left|right/i.test(name)) expect([name, p[3 * x[3 * from[triangle]!]!]! > 0]).toEqual([name, /left/i.test(name)]);
        all.push(name);
      }
    }
    expect(all).toEqual(expect.arrayContaining(['Tail', 'Head', 'Left leg', 'Right leg', 'Left arm', 'Right arm', 'Left eye', 'Right eye', ...CLAWS('Left'), ...CLAWS('Right')]));
  }, 120_000);
  it('cut from top to bottom: an arm that sticks out alone is no tail, and one eye is no eye for sure', () => {
    const [right, left] = after(0);
    expect(right).toContain('Right arm');
    expect(left).toEqual(expect.arrayContaining(['Left arm', 'Left leg', ...CLAWS('Left')]));
    for (const list of [right!, left!]) {
      expect(list.filter((n) => /Tail| eye|Mouth/.test(n))).toEqual([]);
      expect(list.some((n) => n.startsWith('Black, '))).toBe(true);
    }
    expect([...right!, ...left!].filter((n) => /Left/.test(n)).every((n) => left!.includes(n))).toBe(true);
  }, 120_000);
});
