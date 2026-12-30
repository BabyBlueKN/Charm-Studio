import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { filamentById, makeSetup, printerById, slotFor } from '@charm-studio/catalog';
import { rect } from '@charm-studio/contours';
import { commands, createProject, DocumentStore, type Project } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel/browser';
import { faultOf, faultyParts, notedPlaces } from './faults';

// The page starts workers when it loads; asking needs none.
vi.stubGlobal('Worker', class { postMessage(): void { /* nothing runs */ } addEventListener(): void { /* nothing runs */ } terminate(): void { /* nothing runs */ } });
let app: typeof import('./app'), printing: typeof import('../printing/printing');
beforeAll(async () => { app = await import('./app'); printing = await import('../printing/printing'); }, 60_000);

const THIN = 'The wall of the cutter is only about 0.02 mm thick at its cutting edge in one place, and it has to be 0.5 mm.';
/** A set that was made, with a cutter that is too thin in one place. */
function set(severity: 'error' | 'warning' = 'error') {
  const s = new DocumentStore(createProject('Set')), tough = filamentById(cat, 'GFA10')!;
  commands.setPrinter(s, makeSetup(printerById(cat, 'N2S')!, 0.4));
  const { stampId, cutterId } = commands.addCookieSet(s, { name: 'Box', artwork: { detail: [rect(-5, -5, 5, 5)], silhouette: [rect(-20, -20, 20, 20)], source: null }, hole: false, handle: false });
  commands.assignFilament(s, s.project.rootIds.slice(), commands.addFilament(s, slotFor(tough, tough.colours[0]!)));
  const at = (x: number, top: number) => ({ min: [x, -20, 0], max: [x + 40, 20, top] }) as unknown as NonNullable<NodeResult['bounds']>;
  const result = (id: string, x: number, top: number, more: Partial<NodeResult> = {}): [string, NodeResult] => [id, { id, geomKey: id, meshKey: id, bounds: at(x, top), localBounds: at(-20, top), volume: 1, ...more }];
  const results = new Map([result(stampId, -60, 7), result(cutterId!, 10, 17, { issues: [{ severity, code: 'cutter-blade-thin', message: THIN, at: [[3, 4]] }] })]);
  return { s, p: s.project, results, stampId, cutterId: cutterId! };
}

describe('a part below its standard', () => {
  it('is named with its reason, also inside a group; a warning and a hidden part stop nothing', () => {
    const { s, p, results, cutterId } = set();
    expect(faultyParts(p, results)).toEqual([{ id: cutterId, name: p.nodes[cutterId]!.name, why: THIN }]);
    expect(faultyParts(set('warning').p, set('warning').results)).toEqual([]);
    expect(faultOf(p, new Map([[cutterId, { error: 'It could not be made.' }]]), cutterId)).toBe('It could not be made.');
    const group = commands.group(s, [cutterId]);
    expect(faultyParts(s.project, results).map((f) => f.id)).toEqual([group]);
    const hidden: Project = { ...p, nodes: { ...p.nodes, [cutterId]: { ...p.nodes[cutterId]!, visible: false } } };
    expect(faultyParts(hidden, results)).toEqual([]);
    expect(notedPlaces(hidden, results, [])).toEqual([]);
  });

  it('is shown in 3D at the top of the part, where it stands; a warning only while the part is chosen', () => {
    const { s, results, cutterId } = set(), warned = set('warning');
    const [x, y] = s.project.nodes[cutterId]!.transform.position;
    expect(notedPlaces(s.project, results, [])).toEqual([[x + 3, y + 4, s.project.nodes[cutterId]!.transform.position[2] + 17]]);
    expect(notedPlaces(warned.p, warned.results, [])).toEqual([]);
    expect(notedPlaces(warned.p, warned.results, [warned.cutterId])).toHaveLength(1);
  });

  it('keeps the set from being ready, with settings and without', () => {
    const { p, results } = set(), fine = set('warning');
    const rep = printing.exportReport(p, results, true, cat);
    expect(rep.ready).toBe(false);
    expect(rep.issues.filter((i) => i.severity === 'error').map((i) => i.message)).toContain(`"${Object.values(p.nodes).find((n) => n.kind === 'cutter')!.name}" has a geometry problem: ${THIN}`);
    expect(printing.exportReport(fine.p, fine.results, true, cat).issues.some((i) => i.message.includes(THIN))).toBe(false);
  });
});

describe('saving it', () => {
  beforeEach(() => {
    const { p, results } = set();
    app.docStore.load(p);
    app.useApp.setState({ results, resultsProject: app.docStore.project, toasts: [] });
    vi.spyOn(app.kernel, 'whenIdle').mockResolvedValue(true);
  });
  it.each(['fast', 'shapes'] as const)('makes no file and says why (%s), stamps and cutters together or apart', async (exportQuality) => {
    printing.usePrinting.setState({ catalog: cat, exportQuality });
    const meshes = vi.spyOn(app.kernel, 'exportMeshes');
    expect(await printing.makeBambu()).toBeNull();
    expect(await printing.makeBambu('cutters')).toBeNull();
    expect(meshes).not.toHaveBeenCalled();
    expect(app.useApp.getState().toasts.map((t) => t.text).join()).toContain('0.02 mm');
  });
});
