import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutInlay, likeOf, loadEngine, marginColoured, triangleArea, wholeMark, type Engine, type TriMesh, type Vec3 } from '../src';

const D = splitterDefaults, sizes = { ...D.inlay, gapMm: D.pegs.gapMm, ledgeMm: D.clean.sizes.ledgeMm, mostAstray: D.inlayAstray }, SKIN: Vec3 = [232, 190, 170], DARK: Vec3 = [14, 12, 12];
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const mid = (m: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (m.positions[3 * m.indices[3 * t]! + k]! + m.positions[3 * m.indices[3 * t + 1]! + k]! + m.positions[3 * m.indices[3 * t + 2]! + k]!) / 3) as Vec3;
/** A ball with a dark eye in front, 5 mm in radius, with three pointed lashes out to 8.5 mm; a speck of the same colour beside it, and a long fold above. */
function face() {
  const m: Manifold = engine.Manifold.sphere(20, 128).refineToLength(0.45), g = m.getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }), n = c.indices.length / 3;
  const part = { ...c, source: Int32Array.from({ length: n }, (_, t) => t) }, kind = Array.from({ length: n }, (_, t): 'skin' | 'eye' | 'lash' | 'tip' | 'speck' | 'fold' => {
    const [x, y, z] = mid(part, t), r = Math.hypot(x, z), turn = Math.atan2(z, x);
    if (y < 0) return 'skin';
    if (r < 5) return 'eye';
    for (const at of [-0.45, 0, 0.45]) if (r < 8.5 && Math.abs(Math.sin(turn - at)) * r < 0.75 * (1 - (r - 5) / 3.6) && x > 0) return r < 7 ? 'lash' : 'tip';
    if (Math.hypot(x + 5.8, z) < 0.4) return 'speck';
    return Math.abs(r - 6.2) < 0.3 && z > 4.6 ? 'fold' : 'skin';
  });
  return { part, kind, rgb: (t: number): Vec3 => (kind[t] === 'skin' ? SKIN : DARK), chosen: Uint8Array.from(kind, (k) => Number(k === 'eye' || k === 'lash')) };
}

describe('something small on even skin, taken whole (cleanup 16)', () => {
  it('takes the tips of the lashes along, with a margin of skin, and tells specks from a fold', () => {
    const { part, kind, rgb, chosen } = face(), mark = wholeMark(part, chosen, rgb, { ...D.wholeMark, marginMm: 0.4 })!;
    const share = (k: string, of: Uint8Array): number => { const all = kind.flatMap((v, t) => (v === k ? [t] : [])); expect(all.length).toBeGreaterThan(3); return all.filter((t) => of[t]).length / all.length; };
    expect([share('eye', mark.on), share('lash', mark.on), share('tip', mark.on)]).toEqual([1, 1, 1]);
    expect([share('eye', mark.margin), share('tip', mark.margin)]).toEqual([0, 0]);
    // The margin is skin, all round, and no more than a little.
    const skin = kind.flatMap((v, t) => (v === 'skin' && mark.on[t] ? [t] : []));
    expect(skin.length).toBeGreaterThan(50);
    expect(skin.every((t) => mark.margin[t])).toBe(true);
    for (const t of skin) expect(Math.hypot(mid(part, t)[0], mid(part, t)[2])).toBeLessThan(9.2);
    expect([share('speck', mark.stray), share('fold', mark.stray), share('fold', mark.on)]).toEqual([1, 0, 0]);
  });
  it('tells nothing apart where the skin around it is of several colours, or it has the colour of the skin', () => {
    const { part, rgb, chosen } = face();
    expect(wholeMark(part, chosen, () => SKIN, D.wholeMark)).toBeNull();
    expect(wholeMark(part, chosen, (t) => (chosen[t] ? DARK : ([[230, 40, 40], [40, 60, 220], [240, 230, 60], [30, 160, 60]] as Vec3[])[t % 4]!), D.wholeMark)).toBeNull();
    expect(wholeMark(part, chosen, () => null, D.wholeMark)).toBeNull();
    expect(wholeMark(part, chosen, rgb, D.wholeMark)).not.toBeNull();
  });
  it('leaves a part that was divided inside its own colour as it was chosen', () => {
    const { part, rgb, chosen } = face(), half = Uint8Array.from(chosen, (v, t) => Number(v && mid(part, t)[2] < 0)), now = { ...D.wholeMark, ...D.dividedMark };
    // Without looking, the half grows over the line into the other.
    expect(wholeMark(part, half, rgb, D.wholeMark)!.on.some((v, t) => v && mid(part, t)[2] > 0.5 && chosen[t])).toBe(true);
    expect(wholeMark(part, half, rgb, now)).toBeNull();
    // Nor when the other half is off, and only the face of that cut lies beside it.
    const cut = { ...part, source: part.source.map((s, t) => (chosen[t] && !half[t] ? -1 : s)) };
    expect(wholeMark(cut, half, rgb, D.wholeMark)).not.toBeNull();
    expect(wholeMark(cut, half, rgb, now)).toBeNull();
  });
  it('comes off with all of its lashes, and shows no skin', () => {
    const { part, kind, rgb, chosen } = face(), mark = wholeMark(part, chosen, rgb, D.wholeMark)!, cut = cutInlay(engine, part, mark.on, { ...sizes, whole: D.wholeMark.outline }, { ...D.inlayPlug, skinMm: D.inlaySkinMm }), [eye, body] = cut.parts;
    expect(cut.gates.passed).toBe(true);
    for (const p of cut.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
    expect(cut.plugMm).toBeGreaterThan(0);
    const area = (m: TriMesh & { source: Int32Array }, yes: (s: number) => boolean): number => m.source.reduce((a, s, t) => a + (yes(s) ? triangleArea(m.positions, m.indices, t) : 0), 0), its = (s: number): boolean => s >= 0 && ['eye', 'lash', 'tip'].includes(kind[s]!);
    expect(area(body!.mesh, its)).toBeLessThan(0.003 * area(eye!.mesh, its));
    const margin = (s: number): boolean => !mark.on[s] || !!mark.margin[s], shown = { ...eye!.mesh, source: marginColoured(eye!.mesh, margin, D.wholeMark.colourMm) };
    expect(area(shown, (s) => s !== -1 && margin(Math.max(s, likeOf(s))))).toBe(0);
    // What the cut made is no skin and stays as it is.
    expect(area(shown, (s) => s === -1)).toBeCloseTo(area(eye!.mesh, (s) => s === -1), 6);
    // The speck takes the colour of the skin around it.
    const clean = marginColoured(body!.mesh, (s) => !!mark.stray[s], D.wholeMark.colourMm);
    expect(area({ ...body!.mesh, source: clean }, (s) => s !== -1 && kind[Math.max(s, likeOf(s))] === 'speck')).toBe(0);
  });
});
