/** No model printed from Edit is weaker than the least that the owner set after a figure was crushed by hand (2027-01-01). Made-up shapes only. */
import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { filamentById, makeSetup, printerById, slotFor } from '@charm-studio/catalog';
import { rect } from '@charm-studio/contours';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import type { MeshData, NodeResult } from '@charm-studio/kernel';
import { NO_CHANGES, type OwnChanges } from '@charm-studio/printopt';
import { STANDARD_PART_SETTINGS } from './exportQuality';

vi.stubGlobal('Worker', class { postMessage(): void { /* nothing runs */ } addEventListener(): void { /* nothing runs */ } terminate(): void { /* nothing runs */ } });
let app: typeof import('./printing'), state: typeof import('../state/app');
beforeAll(async () => { app = await import('./printing'); state = await import('../state/app'); }, 60_000);
beforeEach(() => app.usePrinting.setState({ exportQuality: 'fine' }));

const block = (w: number, d: number, h: number): MeshData => ({ normals: new Float32Array(24), positions: new Float32Array([0, 0, 0, w, 0, 0, w, d, 0, 0, d, 0, 0, 0, h, w, 0, h, w, d, h, 0, d, h]), indices: new Uint32Array([0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]) }) as unknown as MeshData;
function design(cookies = false) {
  const s = new DocumentStore(createProject('Models'));
  commands.setPrinter(s, makeSetup(printerById(cat, 'N2S')!, 0.4));
  if (cookies) commands.addCookieSet(s, { name: 'Box', artwork: { detail: [rect(-5, -5, 5, 5)], silhouette: [rect(-20, -20, 20, 20)], source: null }, hole: true, handle: false });
  const set = s.project.rootIds.slice(), body = commands.addPrimitive(s, 'box'), leg = commands.addPrimitive(s, 'box'), ids = s.project.rootIds.slice();
  commands.assignFilament(s, ids, commands.addFilament(s, slotFor(filamentById(cat, 'GFA00')!, filamentById(cat, 'GFA00')!.colours[0]!)));
  state.useApp.setState({ meshes: new Map([['body', block(30, 30, 30)], ['leg', block(8, 8, 30)]]) });
  const results = new Map(ids.map((id, i) => [id, { id, meshKey: id === body ? 'body' : id === leg ? 'leg' : id, bounds: { min: [i * 45 - 90, -20, 0], max: [i * 45 - 60, 20, 12] } } as unknown as NodeResult]));
  const plan = (own: OwnChanges = NO_CHANGES) => { const r = app.planFor(s.project, results, cat, own); if (!r?.ok) throw new Error(r?.error ?? 'no plan'); const of = (id: string): Record<string, unknown> => ({ ...r.plan.process.settings, ...r.plan.globalSettings, ...r.plan.objects.find((o) => o.id === id)!.settings }); return { plan: r.plan, of }; };
  /** With a plain block for every part of the cookie set too. */
  const fill = (): void => state.useApp.setState({ meshes: new Map([['body', block(30, 30, 30)], ['leg', block(8, 8, 30)], ...set.map((id) => [id, block(20, 20, 5)] as const)]) });
  return { s, set, body, leg, plan, fill };
}

describe('the least strength of models printed from Edit', () => {
  const least = { sparse_infill_density: 15, top_shell_layers: 5, top_shell_thickness: 1, bottom_shell_layers: 3, bottom_shell_thickness: 0.6 };
  const numbers = (s: Record<string, unknown>): Record<string, number> => Object.fromEntries([...Object.keys(least), 'wall_loops'].map((k) => [k, Number.parseFloat(String(s[k]))]));
  it('is three walls, closed tops and bottoms and a real filling, and one wall more in a thin part', () => {
    const d = design(), { of } = d.plan();
    expect(numbers(of(d.body))).toEqual({ ...least, wall_loops: 3 });
    expect(numbers(of(d.leg))).toEqual({ ...least, wall_loops: 4 });
  });
  it('gives way to what a person chose, for all parts or for one', () => {
    const d = design(), all = d.plan({ all: { wall_loops: '2', sparse_infill_density: '10%' }, parts: {} });
    expect([d.body, d.leg].map((id) => [all.of(id).wall_loops, all.of(id).sparse_infill_density])).toEqual([['2', '10%'], ['2', '10%']]);
    expect(d.plan({ all: {}, parts: { [d.leg]: { wall_loops: '3' } } }).of(d.leg).wall_loops).toBe('3');
  });
  it('prints a model without overhangs inner/outer/inner in the fine choices, as it is turned, with three walls at least', () => {
    const d = design(), order = (id: string, own?: OwnChanges): unknown => d.plan(own).of(id).wall_sequence;
    expect([order(d.body), order(d.leg)]).toEqual(['inner-outer-inner wall', 'inner-outer-inner wall']);
    expect(order(d.body, { all: { wall_loops: '2' }, parts: {} })).not.toBe('inner-outer-inner wall');
    commands.setOptimisation(d.s, { strategy: 'balanced', custom: null });
    expect(order(d.body)).not.toBe('inner-outer-inner wall');
    commands.setOptimisation(d.s, { strategy: 'max-detail', custom: null });
    expect(order(d.body)).toBe('inner-outer-inner wall');
    // On an edge its two lower sides hang over.
    d.s.transact('Turn', (p) => { const n = p.nodes[d.body]!; n.transform = { ...n.transform, rotation: [45, 0, 0] }; });
    expect(order(d.body)).not.toBe('inner-outer-inner wall');
  });
  it('leaves older cookie sets without the new order of walls', () => {
    const d = design(true);
    d.s.transact('Older', (p) => { for (const id of d.set) { const n = p.nodes[id] as unknown as { settings?: { standard?: string } }; if (n.settings) n.settings.standard = 'legacy'; } });
    d.fill();
    expect(app.requiresGeometryOnly(d.s.project)).toBe(false);
    for (const id of d.set) expect(d.plan().of(id).wall_sequence).not.toBe('inner-outer-inner wall');
    expect(d.plan().of(d.body).wall_sequence).toBe('inner-outer-inner wall');
  });
  it('leaves a cookie set as its standard has it', () => {
    const d = design(true), { of } = d.plan();
    for (const id of d.set) expect(of(id)).toMatchObject(STANDARD_PART_SETTINGS);
  });
  it('holds for a model beside a cookie set, in every quality, and changes nothing of the set', () => {
    for (const q of ['fine', 'fast', 'ultra'] as const) {
      app.usePrinting.setState({ exportQuality: q });
      const d = design(true), { plan, of } = d.plan();
      for (const [k, v] of Object.entries({ ...least, wall_loops: 3 })) expect(numbers(of(d.body))[k], `${q} body ${k}`).toBeGreaterThanOrEqual(v);
      for (const [k, v] of Object.entries({ ...least, wall_loops: 4 })) expect(numbers(of(d.leg))[k], `${q} leg ${k}`).toBeGreaterThanOrEqual(v);
      expect(plan.globalSettings.wall_loops, q).toBeUndefined();
      for (const id of d.set) expect(of(id), q).toMatchObject(STANDARD_PART_SETTINGS);
      const fewer = d.plan({ all: { wall_loops: '2' }, parts: {} });
      expect(numbers(fewer.of(d.body)).wall_loops, q).toBe(2);
    }
  });
});
