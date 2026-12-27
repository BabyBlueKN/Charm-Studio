/** An opened file stays as its maker laid it; the Print page names what would not stand on the plate, before it is saved. */
import 'fake-indexeddb/auto';
import { beforeAll, expect, it, vi } from 'vitest';
import type { Project } from '@charm-studio/document';
import { Evaluator } from '@charm-studio/kernel';
import { cat, openWithSettings } from './fileSettingsHarness';
import { slicerSample } from './slicerSample';

// The page starts workers when it loads; this needs none.
vi.stubGlobal('Worker', class { postMessage(): void { /* nothing runs */ } addEventListener(): void { /* nothing runs */ } terminate(): void { /* nothing runs */ } });
let app: typeof import('./printing');
beforeAll(async () => { app = await import('./printing'); }, 60_000);

/** What the page says of the sample with one of its parts put higher, by its place among them. */
async function said(at: number, up: number): Promise<{ ready: boolean; says: string[] }> {
  const { project } = openWithSettings(slicerSample()), id = project.rootIds[at]!, n = project.nodes[id]!, [x, y, z] = n.transform.position;
  project.nodes[id] = { ...n, transform: { ...n.transform, position: [x, y, z + up] } };
  const { results } = await new Evaluator().evaluate({ nodes: project.nodes, rootIds: project.rootIds, generation: 1, quality: 'performance', knownMeshKeys: [] });
  const r = app.exportReport(project as Project, new Map(results.map((q) => [q.id, q])), true, cat);
  return { ready: r.ready, says: r.issues.filter((i) => /in the air|below the plate/.test(i.message)).map((i) => `${i.severity}: ${i.message}`) };
}

it('says nothing of parts that stand on their plates', async () => {
  expect(await said(2, 0)).toEqual({ ready: true, says: [] });
});
it('names a part that goes below the plate, and does not save it like that', async () => {
  expect(await said(2, -1)).toEqual({ ready: false, says: ['error: "Lid" goes 1.00 mm below the plate.'] });
});
it('names a part that starts in the air, and saves it when that is wanted', async () => {
  expect(await said(2, 1)).toEqual({ ready: true, says: ['warning: "Lid" would start in the air on plate 2.'] });
});
it('takes parts that are one object together: the upper one does not start in the air', async () => {
  expect((await said(1, 1)).says).toEqual([]);
});
