/** Building a set ahead (`Evaluator.prepare`): the set that is added then is there at once, and is the very same. */
import { isDeepStrictEqual } from 'node:util';
import { beforeAll, expect, it } from 'vitest';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { Evaluator } from '../src/occt/evaluator';
import type { EvalResponse } from '../src/types';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

const circle = (r: number, turn = 1) => Array.from({ length: 48 }, (_, i): [number, number] => { const a = (turn * 2 * Math.PI * i) / 48; return [r * Math.cos(a), r * Math.sin(a)]; });
const set = (r = 20) => ({ name: 'Ring', mode: 'deboss' as const, cutter: true, hole: true, handle: true, lock: true, artwork: { detail: [{ outer: circle(r), holes: [circle(r - 1, -1)] }], silhouette: [{ outer: circle(r + 2), holes: [] }], source: null } });
const design = (r?: number) => { const s = new DocumentStore(createProject()); commands.addCookieSet(s, set(r)); return s; };
let gen = 0;
const evaluate = (ev: Evaluator, s: DocumentStore) => ev.evaluate({ generation: ++gen, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'quality', knownMeshKeys: [] });
const prepare = (ev: Evaluator, s: DocumentStore) => ev.prepare({ nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'quality' });
/** Everything but the ids, which are new for every set, and the numbers OCCT gives its faces, which are new for every build (the third of each face group). */
const made = (r: EvalResponse) => r.results.map(({ id: _, mesh, ...x }) => ({ ...x, mesh: mesh && { ...mesh, faceGroups: Array.from(mesh.faceGroups).filter((_, i) => i % 3 < 2) } }));

it('a set built ahead is found by its content, and equals one built when it is added', async () => {
  const ev = new Evaluator();
  await prepare(ev, design());
  const ahead = await evaluate(ev, design()), alone = await evaluate(new Evaluator(), design());
  expect(ahead.timings.built).toBe(0);
  expect(alone.timings.built).toBe(3);
  expect(isDeepStrictEqual(made(ahead), made(alone))).toBe(true);
});

it('keeps the parts of the design that is shown, and only the newest set built ahead', async () => {
  const ev = new Evaluator(), shown = design(15);
  await evaluate(ev, shown);
  await prepare(ev, design(20));
  const one = ev.stats();
  await prepare(ev, design(22));
  expect(ev.stats()).toEqual(one);
  expect((await evaluate(ev, shown)).timings.built).toBe(0);
  // Not added: nothing of it stays.
  expect(ev.stats().shapes).toBe(3);
});

it('the same set asked for once more goes on being built', async () => {
  const ev = new Evaluator(), first = prepare(ev, design());
  expect(prepare(ev, design())).toBe(first);
  await first;
  expect((await evaluate(ev, design())).timings.built).toBe(0);
  // Evaluated since: what is asked for now is looked at afresh.
  await evaluate(ev, design(15));
  await prepare(ev, design());
  expect((await evaluate(ev, design())).timings.built).toBe(0);
});

it('an edit goes first, and what was finished by then is used', async () => {
  const ev = new Evaluator(), first = prepare(ev, design());
  const r = await evaluate(ev, design());
  await first;
  expect(r.cancelled).toBeUndefined();
  expect(isDeepStrictEqual(made(r), made(await evaluate(new Evaluator(), design())))).toBe(true);
});

it('does nothing while a design is being evaluated', async () => {
  const ev = new Evaluator(), s = design(15), running = evaluate(ev, s);
  await prepare(ev, design(20));
  expect((await running).results).toHaveLength(3);
  expect(ev.stats().shapes).toBe(3);
});
