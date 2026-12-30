/** Choose by name (CX-56) once a figure was cut: every name that is offered takes something, whichever part it is on, with colours and without. */
import { beforeAll, describe, expect, it } from 'vitest';
import { connect, cutAtPlane, loadEngine, type Engine, type Vec3 } from '@charm-studio/mesh';
import { makeDoll } from '../../../../packages/mesh/test/doll';
import { PickJob } from './pickJob';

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
    const job = new PickJob(part, colours);
    return job.names().map(({ name, triangle }) => { const { reason, loop, areas } = job.pick({ points: [{ triangle, out: false }], strokes: [] }); return { name, face: source[triangle]! < 0, reason, line: (loop?.length ?? 0) > 5, areas: areas.length }; });
  });
}
describe('names on the parts of a cut figure', () => {
  it.each([['tall', 2, 0.5], ['tall', 0, 0.5], ['round', 2, 0.5], ['round', 2, 0.25]] as const)('%s, cut along %s at %s: each takes what it says', (look, axis, share) => {
    for (const painted of [true, false]) for (const part of named(look, axis, share, painted)) for (const { name, ...is } of part) expect({ name, ...is }).toEqual({ name, face: false, reason: null, line: true, areas: 1 });
  }, 120_000);
  it('the head and the legs keep their names where the cut went through them, on a figure of one colour too', () => {
    const list = [named('tall', 2, 0.5, true), named('tall', 2, 0.5, false)].map((parts) => parts.flat().map((n) => n.name));
    expect(list[0]).toEqual(expect.arrayContaining(['Head', 'Left eye', 'Right eye', 'Legs']));
    expect(list[1]).toEqual(expect.arrayContaining(['Head']));
    expect(list[1]!.some((n) => / leg$/.test(n))).toBe(true);
  }, 120_000);
});
