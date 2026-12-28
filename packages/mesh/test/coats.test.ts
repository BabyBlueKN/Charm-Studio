import { beforeAll, describe, expect, it } from 'vitest';
import { alongOrder, bareCoats, carryCoats, coatsOn, coatWhole, connect, cutAtPlane, loadEngine, neighboursOf, packCoats, sameColourArea, type Coat, type Engine, type TriMesh } from '../src/index';
import { sphere } from './shapes';

interface Named extends Coat { id: string }
type Mesh = TriMesh & { source: Int32Array };
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const middle = (m: TriMesh, t: number, k: number): number => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0);
const whole = (): Mesh => { const m = connect(sphere(20, 40)); return { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) }; };
/** Coat 1 on the right, coat 2 on top of the left. */
const painted = (m: Mesh): Uint8Array => Uint8Array.from(m.source, (_, t) => (middle(m, t, 0) > 0 ? 1 : middle(m, t, 2) > 5 ? 2 : 0));

describe('filaments put on by hand', () => {
  it('is kept as text and comes back the same', () => {
    const of = painted(whole()), kept = packCoats<Named>(of, [{ id: 'a' }, { id: 'b' }]);
    expect(kept.coats.map((c) => c.id)).toEqual(['a', 'b']);
    expect(coatsOn(JSON.parse(JSON.stringify(kept)) as typeof kept, of.length)).toEqual(of);
  });
  it('says nothing on another part, or when it is damaged', () => {
    const of = painted(whole()), kept = packCoats<Named>(of, [{ id: 'a' }, { id: 'b' }]);
    expect(coatsOn(kept, of.length + 1)).toBeNull();
    expect(coatsOn({ ...kept, coats: [{ id: 'a', on: '%%%' } as Named] }, of.length)).toBeNull();
  });
  it('gives a whole part one colour, and forgets coats that are on nothing', () => {
    const one = coatWhole<Named>(7, { id: 'a' });
    expect(coatsOn(one, 7)).toEqual(new Uint8Array(7).fill(1));
    expect(packCoats<Named>(new Uint8Array(7).fill(2), [{ id: 'a' }, { id: 'b' }])).toEqual({ triangles: 7, coats: [{ id: 'b' }] });
    expect(bareCoats(packCoats<Named>(new Uint8Array(7), [{ id: 'a' }]))).toBe(true);
  });
  it('goes along through a cut, by where the skin lies, and not onto the cut face', () => {
    const m = whole(), of = painted(m), r = cutAtPlane(engine, m, { normal: [0, 0.6, 0.8], point: [0, 0, 3] });
    expect(r.parts).toHaveLength(2);
    for (const p of r.parts) {
      const mesh = p.mesh as Mesh, got = carryCoats([{ mesh: m, of }], mesh, 0.3);
      let cut = 0;
      mesh.source.forEach((s, t) => { if (s === -1) { cut++; expect(got[t]).toBe(0); } else expect(got[t]).toBe(of[s]); });
      expect(cut).toBeGreaterThan(0);
      expect(new Set(got).size).toBe(3);
      // The two halves back on one: nothing is lost on the way.
      expect(alongOrder(mesh.source, got, mesh.source)).toEqual(got);
      expect(carryCoats([{ mesh: m, of: new Uint8Array(of.length).fill(4) }], mesh, 0.3)).toEqual(Uint8Array.from(mesh.source, (s) => (s === -1 ? 0 : 4)));
    }
  });
  it('is not misled by skin that borrows its colour from elsewhere', () => {
    const m = whole(), of = painted(m), healed = { ...m, source: m.source.map((_, t) => (t * 7) % m.source.length) };
    expect(carryCoats([{ mesh: m, of }], healed, 0.3)).toEqual(of);
  });
  it('finds its place on a copy with support beside it and a few triangles less', () => {
    const m = whole(), of = painted(m), to = Int32Array.from([...m.source.slice(0, 50), ...m.source.slice(53), -1, -1, -1]), got = alongOrder(m.source, of, to);
    to.forEach((s, t) => expect(got[t]).toBe(s < 0 ? 0 : of[s]));
  });
  it('takes the area of one colour that hangs together', () => {
    const m = whole(), kinds = painted(m), near = neighboursOf(m.indices, m.positions.length / 3), at = kinds.indexOf(2), on = sameColourArea(near, m.source, kinds, at);
    on.forEach((v, t) => expect(v).toBe(Number(kinds[t] === 2)));
  });
});
