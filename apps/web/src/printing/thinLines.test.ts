/** Small text and artwork print with Arachne: beside cookie parts everywhere, elsewhere on the text and the artwork. Made-up designs only. */
import 'fake-indexeddb/auto';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { filamentById, makeSetup, plateGeometry, printerById, slotFor } from '@charm-studio/catalog';
import { rect } from '@charm-studio/contours';
import { printingDefaults } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, type Project } from '@charm-studio/document';
import { buildBambuProject, type PartMesh } from '@charm-studio/bambu3mf';
import type { NodeResult } from '@charm-studio/kernel';
import type { PlanResult } from '@charm-studio/printopt';
import { partsOfShapes } from '../export/sheetParts';
import { EXPORT_QUALITIES, isDrawn, thinLinesIn } from './exportQuality';

vi.stubGlobal('Worker', class { postMessage(): void { /* nothing runs */ } addEventListener(): void { /* nothing runs */ } terminate(): void { /* nothing runs */ } });
let app: typeof import('./printing');
beforeAll(async () => { app = await import('./printing'); }, 60_000);

const TOP: Record<string, number> = { stamp: 7, cutter: 17, handle: 17.22 }, LOOSE = ['text', 'profile', 'mesh', 'primitive', 'group'];
/** Loose pieces, with a cookie set beside them or without one. The group has text in it. */
function design(cookie: boolean, printer = 'N2S', nozzle = 0.4): { p: Project; results: Map<string, NodeResult> } {
  const s = new DocumentStore(createProject('Set')), tough = filamentById(cat, 'GFA10')!;
  commands.setPrinter(s, makeSetup(printerById(cat, printer)!, nozzle));
  commands.addFilament(s, slotFor(tough, tough.colours[0]!));
  if (cookie) commands.addCookieSet(s, { name: 'Box', artwork: { detail: [rect(-5, -5, 5, 5)], silhouette: [rect(-20, -20, 20, 20)], source: null }, hole: true, handle: true });
  const node = (id: string, kind: string, parentId: string | null = null) => ({ id, kind, name: id, parentId, transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, visible: true, locked: false, role: 'solid', color: '#ffffff', ...(kind === 'group' && { childIds: ['inside'] }) });
  const base = s.project, p = { ...base, nodes: { ...base.nodes, ...Object.fromEntries(LOOSE.map((k) => [k, node(k, k)])), inside: node('inside', 'text', 'group') }, rootIds: [...base.rootIds, ...LOOSE] } as unknown as Project;
  return { p, results: new Map(p.rootIds.map((id, i) => [id, { id, meshKey: id, bounds: { min: [(i % 4) * 50 - 90, i < 4 ? -60 : 20, 0], max: [(i % 4) * 50 - 50, i < 4 ? -20 : 60, TOP[p.nodes[id]!.kind] ?? 3] } } as unknown as NodeResult])) };
}
function planned(cookie: boolean, quality: (typeof EXPORT_QUALITIES)[number]['id'], printer?: string, nozzle?: number) {
  const { p, results } = design(cookie, printer, nozzle);
  app.usePrinting.setState({ exportQuality: quality });
  const r = app.planFor(p, results, cat);
  if (!r?.ok) throw new Error(r?.error ?? 'no plan');
  const all = r.plan.globalSettings.wall_generator ?? r.plan.process.settings.wall_generator;
  return { p, results, r, plan: r.plan, walls: Object.fromEntries(r.plan.objects.map((o) => [p.nodes[o.id]!.kind, o.settings.wall_generator ?? all])) };
}

describe('walls that follow thin lines', () => {
  it('are on every part of a file with cookie parts, and on the file itself', () => {
    for (const [printer, nozzle] of [['N2S', 0.4], ['N2S', 0.2], ['N6', 0.4]] as const) for (const { id } of EXPORT_QUALITIES) {
      const { walls, plan, r } = planned(true, id, printer, nozzle);
      expect(new Set(Object.values(walls)), `${printer} ${nozzle} ${id}`).toEqual(new Set(['arachne']));
      expect(Object.keys(walls).sort()).toEqual(['cutter', 'handle', ...LOOSE, 'stamp'].sort());
      expect(plan.globalSettings.wall_generator).toBe('arachne');
      expect(thinLinesIn(r)).toBe('all');
    }
  });
  it('are only on text and artwork in other designs', () => {
    const { walls, r } = planned(false, 'fine');
    expect(walls).toEqual({ text: 'arachne', profile: 'arachne', group: 'arachne', mesh: 'classic', primitive: 'classic' });
    expect(thinLinesIn(r)).toBe('some');
    const { plan } = r as Extract<PlanResult, { ok: true }>;
    expect(thinLinesIn({ ok: true, plan: { ...plan, objects: plan.objects.filter((o) => o.id === 'mesh') } })).toBeNull();
    expect(thinLinesIn(null)).toBeNull();
  });
  it('are known for a model with text put on it, and go along to the print list', () => {
    const { p } = design(false), lettered = { ...p, nodes: { ...p.nodes, mesh: { ...p.nodes.mesh!, texts: { list: [{ text: {} }] } } } } as unknown as Project;
    expect([isDrawn(p, 'mesh'), isDrawn(lettered, 'mesh'), isDrawn(lettered, 'primitive')]).toEqual([false, true, false]);
    const shape = { name: 'A', positions: Float32Array.from([0, 0, 0, 9, 0, 0, 0, 9, 0, 0, 0, 9]), indices: Uint32Array.from([0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3]) };
    expect(partsOfShapes([{ ...shape, drawn: true }, { ...shape, name: 'B' }], 1, true).map((q) => q.part.drawn)).toEqual([true, undefined]);
  });
  it('stand in the saved file as a changed setting, so that Bambu Studio keeps them', () => {
    const { p, results, plan } = planned(true, 'fine'), g = plateGeometry(printerById(cat, 'N2S')!, { width: 256, depth: 256, height: 256 }, printingDefaults.plateGapRatio);
    const box = (id: string): PartMesh => { const { min: a, max: b } = results.get(id)!.bounds!, at = [[a[0], a[1], a[2]], [b[0], a[1], a[2]], [b[0], b[1], a[2]], [a[0], b[1], a[2]], [a[0], a[1], b[2]], [b[0], a[1], b[2]], [b[0], b[1], b[2]], [a[0], b[1], b[2]]]; return { positions: Float64Array.from(at.flat() as number[]), indices: Uint32Array.from([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]) } as unknown as PartMesh; };
    const ids = plan.objects.map((o) => o.id), file = buildBambuProject({ project: p, catalog: cat, presets: bambuPresets, plan, geometry: g, plateOf: new Map(ids.map((id) => [id, 0])), meshes: new Map(ids.map((id) => [id, box(id)])) });
    if (!file.ok) throw new Error(file.issues.map((i) => i.message).join(' '));
    const cfg = JSON.parse(strFromU8(unzipSync(file.bytes)['Metadata/project_settings.config']!)) as Record<string, string | string[]>;
    expect(cfg.wall_generator).toBe('arachne');
    expect([cfg.different_settings_to_system].flat()[0]).toContain('wall_generator');
  });
});
