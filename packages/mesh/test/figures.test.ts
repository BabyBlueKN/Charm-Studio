/** The made-up figures of the test set are what their list of parts says: every named thing is there and seen, and each mesh is closed. */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadEngine, type Engine } from '../src/index';
import { neighboursOf } from '../src/regions';
import { FIGURES, makeFigure } from './figures';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

it('has more than thirty, eight of them kept aside, and every thing in one part only', () => {
  expect(FIGURES.length).toBeGreaterThanOrEqual(30);
  expect(new Set(FIGURES.map((f) => f.id)).size).toBe(FIGURES.length);
  expect(FIGURES.filter((f) => f.aside)).toHaveLength(8);
  for (const f of FIGURES) {
    const names = new Set(f.bits.map((b) => b.name)), said = f.parts.flatMap((w) => w.of);
    expect([f.id, [...said, ...(f.either ?? []).flatMap((w) => w.of)].filter((n) => !names.has(n))]).toEqual([f.id, []]);
    expect([f.id, said.length]).toEqual([f.id, new Set(said).size]);
    expect([f.id, [...names].some((n) => !said.includes(n))]).toEqual([f.id, true]);
  }
});

describe.each(FIGURES.map((f) => [f.id, f] as const))('%s', (_, figure) => {
  it('is closed, and shows each of its things', () => {
    const { mesh, names, truth, seen } = makeFigure(engine, { ...figure, edgeMm: 1.6 });
    expect(neighboursOf(mesh.indices, mesh.positions.length / 3).every((o) => o >= 0)).toBe(true);
    for (const [k, name] of names.entries()) expect([name, truth.some((t, i) => t === k && seen[i] === 1)]).toEqual([name, true]);
  });
});
