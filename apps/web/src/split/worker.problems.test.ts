/**
 * What can go wrong with a model, and what the app does then (owner, 2026-12-24: "make sure every potential problem is addressed"). Each
 * body here has one fault. The rule: a result is either right, or the person is told in plain words; never a wrong part without a word.
 * The list with what the app says is in docs/design/SPLIT_SIZES.md. With EXACT_PROBLEMS_OUT what happened is written to that file.
 */
import { writeFileSync } from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { TriMesh, Vec3 } from '@charm-studio/mesh';
import { CLEANUP, THROUGH_ITSELF } from './recipe';
import type { ModelWorkerApi, PartData } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

const told: string[] = [];
afterAll(() => { if (process.env['EXACT_PROBLEMS_OUT']) writeFileSync(process.env['EXACT_PROBLEMS_OUT'], told.join('\n')); });

const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].map((i): Vec3 => [i & 1 ? 1 : 0, i & 2 ? 1 : 0, i & 4 ? 1 : 0]);
const QUADS = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
/** A box; `at`: its lowest corner; `skip`: a face left out; `flip`: wound from inside. */
function box(size: Vec3, at: Vec3 = [0, 0, 0], { skip = -1, flip = false } = {}): TriMesh {
  const indices = QUADS.flatMap(([a, b, c, e], f) => (f === skip ? [] : flip ? [a!, c!, b!, a!, e!, c!] : [a!, b!, c!, a!, c!, e!]));
  return { positions: Float32Array.from(CORNERS.flatMap((c) => c.map((v, k) => at[k]! + v * size[k]!))), indices: Uint32Array.from(indices) };
}
const both = (a: TriMesh, b: TriMesh): TriMesh => ({ positions: Float32Array.from([...a.positions, ...b.positions]), indices: Uint32Array.from([...a.indices, ...Array.from(b.indices, (i) => i + a.positions.length / 3)]) });
const objOf = (m: TriMesh): ArrayBuffer => new TextEncoder().encode([...Array.from({ length: m.positions.length / 3 }, (_, i) => `v ${m.positions[3 * i]} ${m.positions[3 * i + 1]} ${m.positions[3 * i + 2]}`), ...Array.from({ length: m.indices.length / 3 }, (_, t) => `f ${m.indices[3 * t]! + 1} ${m.indices[3 * t + 1]! + 1} ${m.indices[3 * t + 2]! + 1}`)].join('\n')).buffer as ArrayBuffer;

/** Opens a body, has it checked, and cuts it level at `z`: what the check says, and the parts or the words the cut is refused with. */
async function tried(name: string, m: TriMesh, z: number, scale = 1): Promise<{ ready: boolean; kinds: string[]; parts: PartData[] | null; refused: string | null; whole: number }> {
  await api.open(`${name}.obj`, objOf(m));
  const whole = api.settle(scale, 1).volumeMm3, h = await api.check();
  let parts: PartData[] | null = null, refused: string | null = null;
  try {
    parts = (await api.cut('0', { normal: [0, 0, 1], point: [0, 0, z] }, null, CLEANUP)).parts;
  } catch (e) {
    refused = (e as Error).message;
  }
  const kinds = h.issues.map((i) => i.kind);
  told.push(`${name}: check ${h.ready ? 'ready' : 'not ready'}${kinds.length ? ` (${kinds.join(', ')})` : ''}, ${h.bodies} bodies; cut: ${refused ? `refused, "${refused}"` : `${parts?.length} parts, ${parts?.map((p) => p.volumeMm3.toFixed(3)).join(' + ')} of ${whole.toFixed(3)} mm3`}`);
  return { ready: h.ready, kinds, parts, refused, whole };
}
/** Right: two parts that fill the whole. */
const fills = (r: Awaited<ReturnType<typeof tried>>, whole: number): void => {
  expect(r.refused).toBeNull();
  expect(r.parts!.reduce((s, p) => s + p.volumeMm3, 0) / whole).toBeCloseTo(1, 6);
};
/** Told: the check names the fault, and the cut is refused in words. */
const refuses = (r: Awaited<ReturnType<typeof tried>>, kind: string, words: RegExp): void => {
  expect(r.ready).toBe(false);
  expect(r.kinds).toContain(kind);
  expect(r.parts).toBeNull();
  expect(r.refused).toMatch(words);
};

// In an OBJ up is y: the bodies are given with z up and settled with one turn, so that sizes read as they are written here.
const up = (m: TriMesh): TriMesh => ({ ...m, positions: Float32Array.from({ length: m.positions.length }, (_, i) => (i % 3 === 1 ? m.positions[i + 1]! : i % 3 === 2 ? -m.positions[i - 1]! : m.positions[i]!)) });

describe('a model with a fault is cut right or refused in words', () => {
  it('a sound box, for comparison', async () => fills(await tried('sound box', up(box([40, 30, 60])), 25), 72000));
  it('open: a face is missing', async () => refuses(await tried('open box', up(box([40, 30, 60], [0, 0, 0], { skip: 1 })), 25), 'open', /holes|Repair/));
  it('inside out', async () => refuses(await tried('inside-out box', up(box([40, 30, 60], [0, 0, 0], { flip: true })), 25), 'inside-out', /inside out|Repair/));
  it('no thickness: a closed sheet', async () => {
    const r = await tried('flat sheet', up(box([40, 30, 0])), 25);
    expect(r.ready).toBe(false);
    expect(r.parts).toBeNull();
    expect(r.refused).toBeTruthy();
  });
  // The check names these and says the model is not ready: the app then shows no way to cut (ModelSplit.tsx) until it is repaired.
  it.each([['two boxes through each other', both(box([40, 30, 60]), box([40, 30, 60], [20, 10, 10]))], ['a box inside a box', both(box([40, 30, 60]), box([10, 10, 10], [10, 10, 10]))]] as const)('bodies that share space: %s', async (name, m) => {
    const r = await tried(name, up(m), 25);
    expect(r.ready).toBe(false);
    expect(r.kinds).toContain('overlapping-shells');
  });
  it('a hollow body: the inner one is wound from inside, and both parts are hollow as the model is', async () => {
    const r = await tried('a hollow box', up(both(box([40, 30, 60]), box([20, 10, 40], [10, 10, 10], { flip: true }))), 25);
    expect(r.ready).toBe(true);
    fills(r, 72000 - 8000);
  });
  it('two bodies apart: each is cut where the plane meets it', async () => fills(await tried('two boxes apart', up(both(box([40, 30, 60]), box([40, 30, 60], [50, 0, 0]))), 25), 144000));
  it('very thin: a sheet 0.3 mm thick is cut exactly', async () => fills(await tried('thin sheet', up(box([40, 0.3, 60])), 25), 720));
  it('tiny: 0.6 mm tall', async () => fills(await tried('tiny box', up(box([40, 30, 60])), 0.25, 0.01), 0.072));
  it('huge: 2 m tall', async () => {
    const r = await tried('huge box', up(box([40, 30, 60])), 800, 2000 / 60);
    fills(r, 72000 * (2000 / 60) ** 3);
    // The cut lies where it was asked, to what a number holds at this size.
    expect(Math.max(...r.parts!.map((p) => Math.min(Math.abs(p.min[2] - 800), Math.abs(p.max[2] - 800))))).toBeLessThan(2e-4);
  });
  it('a cut that misses the model', async () => {
    const r = await tried('cut beside the model', up(box([40, 30, 60])), 75);
    expect(r.parts).toBeNull();
    expect(r.refused).toMatch(/does not pass through/);
  });
  it('a cut that would leave a part with no volume: right on a face', async () => {
    for (const z of [60, 0, 60 - 1e-5]) {
      const r = await tried(`cut on a face (${z})`, up(box([40, 30, 60])), z);
      // Refused, or moved so that both parts have a size: never a part as thin as nothing.
      if (r.parts) for (const p of r.parts) expect(p.max[2] - p.min[2]).toBeGreaterThan(0.01);
      else expect(r.refused).toBeTruthy();
    }
  });
  it('a shell that passes through itself is named by the check', async () => {
    // A box whose top is pushed down through its floor at one corner.
    const m = box([40, 30, 60]);
    m.positions.set([0, 5, -20], 12);
    const r = await tried('box through itself', up(m), 25);
    expect(r.kinds).toContain('self-intersecting');
    // Named, not refused (the check says so by design): then what is cut must still add up, or the cut is refused.
    if (r.parts) expect(r.parts.reduce((s, p) => s + p.volumeMm3, 0) / r.whole).toBeCloseTo(1, 4);
  });
  it('a cut through a place where the surface passes through itself says so, and one elsewhere does not', async () => {
    const m = box([40, 30, 60]);
    m.positions.set([0, 5, -20], 12);
    for (const z of [5, 10, 25, 40]) {
      const r = await tried(`box through itself, at ${z}`, up(m), z);
      expect(r.parts).toBeNull();
      expect(r.refused).toBe(`${THROUGH_ITSELF} Repair the model first, or cut somewhere else.`);
    }
    // A sound box beside it on the same plate: the plane goes through that one only, and it is cut.
    const beside = await tried('through itself, cut beside it', up(both(m, box([40, 30, 40], [60, 0, 70]))), 110);
    expect(beside.kinds).toContain('self-intersecting');
    expect(beside.refused).toBeNull();
    expect(beside.parts!.reduce((s, p) => s + p.volumeMm3, 0) / beside.whole).toBeCloseTo(1, 6);
  });
});
