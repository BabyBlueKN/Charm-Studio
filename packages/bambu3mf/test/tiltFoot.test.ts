/** The foot under a figure that is printed tilted: found by the face it stood on, close below it, wide enough, and only where it was asked for. */
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { holdDefaults, safeDefaults, tiltDefaults } from '@charm-studio/defaults';
import { buildFigureProject, holdOf, safetyOf, soleOf, tiltFootFor, type FigurePart } from '../src';

type V3 = [number, number, number];
/** A made-up figure: a wide round skirt, and a straight body with a chin that leans out to the front (-Y). Tilted back by `deg`, on the plate. */
function figure(deg = 0): { positions: Float32Array; indices: Uint32Array } {
  const p: number[] = [], t: number[] = [], N = 48, at = (x: number, y: number, z: number): number => p.push(x, y, z) / 3 - 1;
  const ring = (r: number, z: number): number[] => Array.from({ length: N }, (_, k) => at(r * Math.cos((2 * Math.PI * k) / N), r * Math.sin((2 * Math.PI * k) / N), z)), low = ring(28, 0), top = ring(12, 50), a = at(0, 0, 0), b = at(0, 0, 50);
  for (let k = 0; k < N; k++) { const n = (k + 1) % N; t.push(a, low[n]!, low[k]!, b, top[k]!, top[n]!, low[k]!, low[n]!, top[n]!, low[k]!, top[n]!, top[k]!); }
  // Seen from the side, convex pieces: the body with the neck, and the head.
  for (const side of [[[8, 45], [-6, 45], [-6, 72], [8, 72]], [[8, 72], [-6, 72], [-20, 77], [-20, 100], [8, 100]]] as [number, number][][]) {
    const [l, r] = [-8, 8].map((x) => side.map(([y, z]) => at(x, y, z))) as [number[], number[]];
    for (let k = 0; k < side.length; k++) { const n = (k + 1) % side.length; t.push(l[k]!, r[k]!, r[n]!, l[k]!, r[n]!, l[n]!); if (k > 1) t.push(l[0]!, l[k - 1]!, l[k]!, r[0]!, r[k]!, r[k - 1]!); }
  }
  const s = Math.sin((deg * Math.PI) / 180), c = Math.cos((deg * Math.PI) / 180);
  // The top goes to the back (+Y).
  for (let i = 0; i < p.length; i += 3) [p[i + 1], p[i + 2]] = [c * p[i + 1]! + s * p[i + 2]!, c * p[i + 2]! - s * p[i + 1]!];
  const z0 = Math.min(...p.filter((_, i) => i % 3 === 2));
  return { positions: Float32Array.from(p, (v, i) => (i % 3 === 2 ? v - z0 : v)), indices: Uint32Array.from(t) };
}
const volume = ({ positions: p, indices: t }: { positions: ArrayLike<number>; indices: ArrayLike<number> }): number => { let v = 0; for (let q = 0; q < t.length; q += 3) { const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((d) => p[3 * t[q + k]! + d]!)) as [V3, V3, V3]; v += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return v; };
/** How high a mesh is over a point: its lowest face there that looks down, or its highest that looks up. */
function heightAt({ positions: p, indices: t }: { positions: ArrayLike<number>; indices: ArrayLike<number> }, x: number, y: number, down: boolean): number {
  let best = down ? Infinity : -Infinity;
  for (let q = 0; q < t.length; q += 3) {
    const [a, b, c] = [3 * t[q]!, 3 * t[q + 1]!, 3 * t[q + 2]!] as V3, A = (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[c]! - p[a]!) * (p[b + 1]! - p[a + 1]!);
    if (down ? A > -1e-9 : A < 1e-9) continue;
    const v = ((x - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[c]! - p[a]!) * (y - p[a + 1]!)) / A, w = ((p[b]! - p[a]!) * (y - p[a + 1]!) - (x - p[a]!) * (p[b + 1]! - p[a + 1]!)) / A;
    if (v < 0 || w < 0 || v + w > 1) continue;
    const z = p[a + 2]! + v * (p[b + 2]! - p[a + 2]!) + w * (p[c + 2]! - p[a + 2]!);
    best = down ? Math.min(best, z) : Math.max(best, z);
  }
  return best;
}
const none = { brimMm: 0, foot: false }, footOf = (deg: number) => tiltFootFor({ ...figure(deg), filament: 2 }, 0.2, tiltDefaults, holdDefaults);

describe('the foot under a tilted figure', () => {
  it('the test shape is closed and looks outwards', () => expect(volume(figure())).toBeGreaterThan(60000));
  it('knows the face a figure stood on, however it is tilted', () => {
    for (const deg of [0, 10, 25]) { const s = soleOf(figure(deg), tiltDefaults.sole)!; expect(s.deg).toBeCloseTo(deg, 1); expect(s.mm2).toBeCloseTo(48 * 0.5 * 28 * 28 * Math.sin((2 * Math.PI) / 48), -1); }
    // A ball has no such face.
    const { positions, indices } = figure();
    expect(soleOf({ positions: Float32Array.from(positions, (v, i) => (i % 3 === 2 && v < 1e-3 ? v - Math.hypot(positions[i - 2]!, positions[i - 1]!) * 0.8 : v)), indices }, tiltDefaults.sole)?.mm2 ?? 0).toBeLessThan(1000);
  });
  it('makes it stand, which it does not by itself', () => {
    for (const deg of [10, 20, 25]) {
      const f = figure(deg), foot = footOf(deg)!;
      expect(foot, `${deg}`).not.toBeNull();
      expect(safetyOf([f], none, holdDefaults, safeDefaults), `${deg}`).not.toBeNull();
      expect(holdOf([f, foot.part.mesh], none, holdDefaults).need, `${deg}`).toBe('ok');
      expect(foot.lever).toBeLessThanOrEqual(tiltDefaults.foot.lever);
      expect(foot.reachMm).toBeLessThanOrEqual(tiltDefaults.foot.reachMm);
      expect(foot.part.filament).toBe(2);
    }
    // The more it leans, the further the foot has to come out behind.
    expect(footOf(25)!.reachMm).toBeGreaterThan(footOf(10)!.reachMm);
  });
  it('is one closed body on the plate that stays below the figure, by the gap under its face and further under what one sees', () => {
    const f = figure(25), { part: { mesh } } = footOf(25)!, edges = new Map<string, number>(), { positions: p, indices: t } = mesh;
    for (let q = 0; q < t.length; q += 3) for (let k = 0; k < 3; k++) { const [a, b] = [t[q + k]!, t[q + ((k + 1) % 3)]!]; edges.set(`${a} ${b}`, (edges.get(`${a} ${b}`) ?? 0) + 1); }
    for (const [e, n] of edges) { expect(n).toBe(1); expect(edges.get(e.split(' ').reverse().join(' '))).toBe(1); }
    expect(volume(mesh)).toBeGreaterThan(1000);
    expect(Math.min(...Array.from(p).filter((_, i) => i % 3 === 2))).toBeCloseTo(0, 5);
    let near = Infinity, under = 0;
    for (let x = -30; x <= 30; x += 2.3) for (let y = -40; y <= 60; y += 2.3) {
      const top = heightAt(mesh, x, y, false), low = heightAt(f, x, y, true);
      if (top === -Infinity || low === Infinity) continue;
      near = Math.min(near, low - top);
      under++;
    }
    expect(under).toBeGreaterThan(200);
    expect(near).toBeGreaterThan(0.2 - 1e-3);
    expect(near).toBeLessThan(0.7);
  });
  it('is not made for a figure that stands flat, or leans so far that the foot would have to come out too wide', () => { for (const deg of [0, 1, 30, 50]) expect(footOf(deg), `${deg}`).toBeNull(); });

  const PLA = bambuCatalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = PLA.colours.slice(0, 2).map((c) => slotFor(PLA, c));
  const made = (deg: number, own?: FigurePart['own'], layoutOnly = true, more: Partial<FigurePart> = {}) => { const r = buildFigureProject({ title: 'F', catalog: bambuCatalog, presets: bambuPresets, printerId: 'N2S', filaments, parts: [{ name: 'Figure', filament: 1, ...figure(deg), ...(own && { own }), ...more }], measured: true, layoutOnly }); if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; ')); return r; };
  it('is in the file when it is asked for, in the filament of the figure, and then nothing speaks against the figure', () => {
    expect(made(25).holds![0]!.need).not.toBe('ok');
    const r = made(25, { tilt_foot: '1' });
    expect(r.holds![0]!.need).toBe('ok');
    expect(r.risks![0]).toBeNull();
    expect(r.stands![0]).toMatchObject({ count: 0 });
    const files = unzipSync(made(25, { tilt_foot: '1' }, false).bytes), config = strFromU8(files['Metadata/model_settings.config']!);
    expect(config).toContain('value="Figure, foot"');
    expect(config).toContain('key="wall_loops" value="1"');
    expect(config).not.toContain('tilt_foot');
    // No brim that would stick to the edge of the dress, unless it was chosen by hand; what stands on that edge is not drawn in.
    expect(config).toContain('key="brim_type" value="no_brim"');
    expect(config).toContain('key="elefant_foot_compensation" value="0"');
    expect(strFromU8(unzipSync(made(25, { tilt_foot: '1', brim_type: 'outer_only', brim_width: '4' }, false).bytes)['Metadata/model_settings.config']!)).toContain('key="brim_type" value="outer_only"');
    // Its painted face decides which filament: no change for the foot alone.
    const n = figure().indices.length / 3, two = made(25, { tilt_foot: '1' }, false, { paint: Uint8Array.from({ length: n }, (_, q) => (q < 4 * 48 ? 2 : 1)) }), says = strFromU8(unzipSync(two.bytes)['Metadata/model_settings.config']!), foot = says.split('<part ').find((v) => v.includes('Figure, foot'))!;
    expect(foot).toContain('key="extruder" value="2"');
  });
  it('keeps what is painted for support elsewhere on the figure', () => {
    const marks = new Map([['paint_supports', new Map([[figure().indices.length / 3 - 1, '4']])]]), model = (more: Partial<FigurePart>) => { const files = unzipSync(made(25, { tilt_foot: '1' }, false, more).bytes); return Object.entries(files).filter(([n]) => n.endsWith('.model')).map(([, b]) => strFromU8(b)).join(''); }, count = (text: string, v: string) => text.split(`paint_supports="${v}"`).length - 1;
    const plain = model({}), painted = model({ marks });
    expect(count(plain, '8')).toBeGreaterThan(0);
    expect([count(plain, '4'), count(painted, '4'), count(painted, '8')]).toEqual([0, 1, count(plain, '8')]);
  });
  it('stays below a figure for which the smooth support is chosen too: that has a row, and nothing of it stands where the foot is', () => {
    // By itself the smooth support does not come for a figure on such a foot, but it has a row to choose it.
    const alone = made(25, { tilt_foot: '1' }, true, { noSlicer: true });
    expect(alone.cradles![0]).toEqual({ can: true, alone: true, asked: false, made: null });
    // Chosen: the foot stays and is still what makes the figure stand. All that hangs here is over the foot or over the figure itself, so no lid has room, and that is said.
    const both = made(25, { tilt_foot: '1', own_cradle: '1' }, true, { noSlicer: true });
    expect(both.cradles![0]).toMatchObject({ can: true, asked: true, lid: { not: 'no-room' } });
    expect(both.holds![0]).toEqual(alone.holds![0]);
    expect(both.risks![0]).toBeNull();
    const config = strFromU8(unzipSync(made(25, { tilt_foot: '1', own_cradle: '1' }, false, { noSlicer: true }).bytes)['Metadata/model_settings.config']!);
    expect(config).toContain('value="Figure, foot"');
    expect(config).not.toContain('value="Figure, support"');
    // Without the foot the lid would stand where the foot is.
    expect(made(25, { own_cradle: '1' }, true, { noSlicer: true }).cradles![0]!.lid!.footMm2).toBeGreaterThan(500);
  });
  it('is left out of the file where the figure stands flat', () => {
    expect(strFromU8(unzipSync(made(0, { tilt_foot: '1' }, false).bytes)['Metadata/model_settings.config']!)).not.toContain('Figure, foot');
    expect(made(0, { tilt_foot: '1' }).holds).toEqual(made(0).holds);
  });
});
