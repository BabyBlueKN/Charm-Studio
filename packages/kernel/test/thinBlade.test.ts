/** A cookie set whose cutter would have a wall of 0.02 mm: it is told with the place, and no file for printing is made of it. */
import { beforeAll, expect, it } from 'vitest';
import { backingMarginMm, difference, rect } from '@charm-studio/contours';
import { commands, createProject, defaultCutterSettings, DocumentStore, stampSettingsForMount, type CutterNode, type StampNode } from '@charm-studio/document';
import { Evaluator } from '../src/occt/evaluator';
import { buildCutterNode, buildStampNode, canMake, stampParams } from '../src/occt/stampNodes';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

/** `wallMm` is left between the two sides of a slit in the cookie, once the stamp and the cutter have their room. */
function set(wallMm: number) {
  const params = stampParams(stampSettingsForMount('deboss', 'none')), w = wallMm + 0.01 + 2 * (defaultCutterSettings().clearanceMm + backingMarginMm(params));
  const store = new DocumentStore(createProject());
  const { cutterId } = commands.addCookieSet(store, { name: 'Slit', hole: false, artwork: { detail: [rect(-15, -15, 15, -8)], silhouette: difference([rect(-20, -20, 20, 20)], [rect(-w / 2, 4, w / 2, 21)]), source: null } });
  return { project: store.project, id: cutterId! };
}

it('a wall of 0.02 mm at the cutting edge is an error of the finished cutter, with its place', () => {
  const { project, id } = set(0.0212), { issues } = buildCutterNode(project.nodes[id] as CutterNode, project.nodes);
  expect(issues[0]).toMatchObject({ severity: 'error', code: 'cutter-blade-thin' });
  const [x, y] = issues[0]!.at![0]!;
  expect(Math.abs(x)).toBeLessThan(0.02);
  expect(y).toBeGreaterThan(3);
  expect(canMake(project.nodes)).toBe(false);
  const wide = set(8);
  expect(buildCutterNode(wide.project.nodes[wide.id] as CutterNode, wide.project.nodes).issues.some((i) => i.severity === 'error')).toBe(false);
  expect(canMake(wide.project.nodes)).toBe(true);
}, 60_000);

it('no STL or STEP file is made of it, also inside a group; the 3D view and the measuring still get their shape', async () => {
  const engine = new Evaluator(), { project, id } = set(0.0212), only = { nodes: project.nodes, rootIds: project.rootIds, only: [id] };
  await expect(engine.exportStl(only)).rejects.toThrow('has a geometry problem: The wall of the cutter is only about 0.02 mm thick');
  await expect(engine.exportStep(only)).rejects.toThrow('only about 0.02 mm thick');
  expect((await engine.exportMeshes(only))[0]!.indices.length).toBeGreaterThan(0);
  const store = new DocumentStore(project), group = commands.group(store, [id]);
  await expect(engine.exportStl({ nodes: store.project.nodes, rootIds: store.project.rootIds, only: [group] })).rejects.toThrow('only about 0.02 mm thick');
  const wide = set(8);
  expect((await engine.exportStl({ nodes: wide.project.nodes, rootIds: wide.project.rootIds, only: [wide.id] })).objects).toBe(1);
}, 120_000);

it('an opening in the outline is told once: the plate covers it and the cutter does not cut it out', () => {
  const told = (size: number, change = {}) => {
    const store = new DocumentStore(createProject()), opening = size ? [rect(-size / 2, -size / 2, size / 2, size / 2)] : [];
    const { stampId, cutterId } = commands.addCookieSet(store, { name: 'Ring', hole: false, artwork: { detail: [rect(-20, -28, 20, -22)], silhouette: difference([rect(-30, -30, 30, 30)], opening), source: null } });
    const { nodes } = store.project, stamp = nodes[stampId] as StampNode, all = { ...nodes, [stampId]: { ...stamp, settings: { ...stamp.settings, ...change } } };
    return [buildCutterNode(nodes[cutterId!] as CutterNode, all).issues.filter((i) => i.code === 'cutter-outer-only').length, buildStampNode(all[stampId] as StampNode, true).info!.openingsClosed];
  };
  for (const size of [6, 20, 36]) expect(told(size), `an opening of ${size} mm`).toEqual([1, 1]);
  expect(told(0)).toEqual([0, 0]);
  // A set from before the standards keeps its opening in the plate.
  expect(told(20, { standard: 'legacy' })).toEqual([1, 0]);
}, 90_000);
