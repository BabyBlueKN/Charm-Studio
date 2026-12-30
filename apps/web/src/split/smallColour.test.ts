/** A small detail that is kept has a filament of its own colour (CX-86; review of 2026-12-29: a lone black button on yellow came out red), and is painted by a click like any other. */
import { describe, expect, it, vi } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { coatsOn, connect, triangleArea, type Vec3 } from '@charm-studio/mesh';
import { sphere } from '../../../../packages/mesh/test/shapes';
import type { HandPaint } from './handPaint';
import type { MakeAsk } from './readyJob';
import { readySizes } from './readyWords';
import type { ModelWorkerApi } from './worker';

const run = vi.hoisted(() => ({ api: null as unknown }));
vi.mock('comlink', () => ({ expose: (jobs: unknown) => { run.api = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: () => ({ make: async (ask: MakeAsk) => (await import('./readyJob')).makeJob(ask) }) }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', () => ({ toast: () => undefined }));
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { terminate(): void { /* it does not run apart */ } });
await import('./worker');
const api = run.api as ModelWorkerApi;

const R = 20, YELLOW = [250, 210, 60], RED = [200, 40, 40], BLACK = [20, 20, 20], at: Vec3 = [R * Math.cos(0.6) * Math.cos(1), R * Math.cos(0.6) * Math.sin(1), R * Math.sin(0.6)], hex = (c: readonly number[]): string => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
/** A ball of 40 mm, red below and yellow above, with one button of `r` mm round on the yellow. `loose`: no two triangles share a corner in the file. */
async function open(r: number, colour: number[], loose: boolean): Promise<{ mm2: number; on: boolean[] }> {
  const { positions: p, indices: x } = connect(sphere(R, 200)), points: string[] = [], faces: string[] = [], ids = new Map<string, number>(), on: boolean[] = [];
  let mm2 = 0;
  const corner = (v: Vec3, rgb: number[]): number => { const l = `v ${v.join(' ')} ${rgb.map((k) => k / 255).join(' ')}`, had = loose ? undefined : ids.get(l); if (had) return had; points.push(l); ids.set(l, points.length); return points.length; };
  for (let t = 0; t < x.length / 3; t++) {
    const q = [0, 1, 2].map((k) => [0, 1, 2].map((a) => p[3 * x[3 * t + k]! + a]!) as Vec3), c = [0, 1, 2].map((a) => (q[0]![a]! + q[1]![a]! + q[2]![a]!) / 3) as Vec3, is = Math.hypot(...c.map((v, k) => v - at[k]!)) < r;
    on.push(is);
    if (is) mm2 += triangleArea(p, x, t);
    faces.push(`f ${q.map((v) => corner(v, is ? colour : c[2] < 0 ? RED : YELLOW)).join(' ')}`);
  }
  await api.open('ball.obj', new TextEncoder().encode([...points, ...faces].join('\n')).buffer as ArrayBuffer);
  api.settle(1, 0);
  await api.check();
  return { mm2, on };
}
/** The colour of the filament that most triangles of the button have in the file for printing, and how many triangles beside it have the same. */
async function prints(key: string, on: readonly boolean[]) {
  const most = D.filaments.most, inks = (await api.inks([key], most))!, look = await api.paintLook([key], false, most, inks.map((_, i) => i + 1), inks.map((i) => i.hex), true, {}), of = [...look.parts[0]!.of].map((f) => inks[f - 1]!.hex);
  return { button: [...new Set(of.filter((_, t) => on[t]))], beside: [...new Set(of.filter((_, t) => !on[t]))].sort(), listed: inks.map((i) => i.hex).sort(), fine: look.fine.length, rare: look.rare };
}

describe('a small button whose colour is nowhere else', () => {
  it.each([[0.2, false], [0.35, false], [0.5, false], [0.7, false], [0.2, true], [0.5, true], [0.7, true]])('of %f mm round prints in its own colour, and that is listed (loose corners: %s)', async (r, loose) => {
    const { mm2, on } = await open(r, BLACK, loose), all = [BLACK, RED, YELLOW].map(hex).sort();
    expect(mm2).toBeGreaterThan(D.colourLines.details.seenMm2);
    expect(mm2).toBeLessThan(2);
    expect(await prints('0', on)).toEqual({ button: [hex(BLACK)], beside: [RED, YELLOW].map(hex).sort(), listed: all, fine: 1, rare: 0 });
  }, 60_000);
  it.each([['black', BLACK], ['brown, which is nearest to the yellow round it', [150, 105, 30]]])('stays whole and %s when Fix colours has run', async (_, colour) => {
    const { mm2 } = await open(0.5, colour, false), made = await api.makeReady('0', { jobs: ['colours'], sizes: readySizes(), done: undefined as never }), key = made?.part?.key ?? '0';
    const most = D.filaments.most, inks = (await api.inks([key], most))!, mine = inks.find((i) => i.hex === hex(colour));
    expect(inks.map((i) => i.hex)).toContain(hex(colour));
    // From half a square mm on its edge is made round, as every line is.
    expect((mine!.parts[key]! * 4 * Math.PI * R * R) / mm2).toBeGreaterThan(1 - D.colourLines.lostShare);
    expect((mine!.parts[key]! * 4 * Math.PI * R * R) / mm2).toBeLessThan(1.05);
  }, 60_000);
  it('is painted by a click on it, and a click beside it paints all round it and not the button', async () => {
    const { on } = await open(0.7, BLACK, false), green = { productId: 'p', colour: 'Green', hex: '#00aa00' }, up = at.map((v) => v / R), put = async (off: number): Promise<number[]> => {
      // The ball stands on its lowest point there.
      const eye = at.map((v, k) => 3 * v + (k === 2 ? R + off : 0)) as Vec3, paint = await api.paintPut('0', { tool: 'area', most: D.filaments.most, eye, ways: [up.map((v) => -v) as Vec3] }, green, {}) as HandPaint;
      return [...coatsOn(paint, on.length)!].flatMap((c, t) => (c ? [t] : []));
    };
    const button = on.flatMap((v, t) => (v ? [t] : []));
    expect(await put(0)).toEqual(button);
    const dress = await put(3);
    expect(dress.length).toBeGreaterThan(on.length / 3);
    expect(dress.filter((t) => on[t])).toEqual([]);
  }, 60_000);
});
