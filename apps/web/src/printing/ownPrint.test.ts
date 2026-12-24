/** The changes of the Print page in a cookie set: what they reach, what keeps the standard, and how they are remembered. */
import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { filamentById, makeSetup, printerById, slotFor } from '@charm-studio/catalog';
import { rect } from '@charm-studio/contours';
import { cutterPrintDefaults, handlePrintDefaults, ownPrintDefaults } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel';
import { NO_CHANGES, readChanges, settingsNow, type OwnChanges, type OwnValues } from '@charm-studio/printopt';
import { STANDARD_PART_SETTINGS } from './exportQuality';
import { changeOwn, designSubject, fixedIds, holdsCookieParts, ownOf, readMine, readRemembered, removeMine, saveMine, setOwn, useOwnPrint } from './ownPrint';

const kept = new Map<string, string>();
vi.stubGlobal('Worker', class { postMessage(): void { /* nothing runs */ } addEventListener(): void { /* nothing runs */ } terminate(): void { /* nothing runs */ } });
vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
let app: typeof import('./printing');
beforeAll(async () => { app = await import('./printing'); }, 60_000);
beforeEach(() => { useOwnPrint.setState({ of: new Map(), mine: [] }); app.usePrinting.setState({ exportQuality: 'fine' }); });

const TOP: Record<string, number> = { stamp: 7, cutter: 17, handle: 17.22 };
function set(nozzle = 0.4, colours = 1) {
  const s = new DocumentStore(createProject('Set')), tough = filamentById(cat, 'GFA10')!;
  commands.setPrinter(s, makeSetup(printerById(cat, 'N2S')!, nozzle));
  commands.addCookieSet(s, { name: 'Box', artwork: { detail: [rect(-5, -5, 5, 5)], silhouette: [rect(-20, -20, 20, 20)], source: null }, hole: true, handle: true });
  const ids = s.project.rootIds.slice(), slots = tough.colours.slice(0, colours).map((c) => commands.addFilament(s, slotFor(tough, c)));
  commands.assignFilament(s, ids, slots[0]!);
  if (slots[1]) commands.assignFilament(s, ids.filter((id) => s.project.nodes[id]!.kind === 'cutter'), slots[1]);
  const results = new Map(ids.map((id, i) => [id, { id, meshKey: id, bounds: { min: [i * 60 - 80, -20, 0], max: [i * 60 - 40, 20, TOP[s.project.nodes[id]!.kind]!] } } as unknown as NodeResult]));
  const idOf = (kind: string): string => ids.find((id) => s.project.nodes[id]!.kind === kind)!;
  const plan = (own?: OwnChanges) => { const r = app.planFor(s.project, results, cat, own); if (!r?.ok) throw new Error(r?.error ?? 'no plan'); return { plan: r.plan, of: (kind: string) => r.plan.objects.find((o) => o.id === idOf(kind))! }; };
  return { p: s.project, idOf, plan };
}
const all = (values: OwnValues): OwnChanges => ({ all: values, parts: {} });

describe('changes in a cookie set', () => {
  it('leaves the plan of the standard as it is without a change', () => {
    const s = set();
    expect(s.plan(NO_CHANGES)).toMatchObject({ plan: s.plan().plan });
    expect(s.plan().of('stamp').settings).toMatchObject(STANDARD_PART_SETTINGS);
    expect(s.plan().of('cutter').recipe).toBe('cutter');
  });
  it('reaches stamps and cutters in every height, and not the handle', () => {
    const s = set(), before = s.plan(), { of, plan } = s.plan(all({ wall_loops: '5', sparse_infill_density: '30%', sparse_infill_pattern: 'gyroid', brim_type: 'outer_only', speed: String(ownPrintDefaults.speed.slower) }));
    for (const kind of ['stamp', 'cutter']) expect(of(kind).settings, kind).toMatchObject({ wall_loops: '5', sparse_infill_density: '30%', sparse_infill_pattern: 'gyroid', wall_generator: 'arachne', enable_support: '0' });
    expect(plan.globalSettings).toMatchObject({ wall_loops: '5', brim_type: 'outer_only' });
    // The recipe keeps its layers, 30 % slower.
    expect(of('cutter').ranges.map((r) => [r.minZ, r.layerHeightMm, Number([r.settings.outer_wall_speed].flat()[0])])).toEqual(cutterPrintDefaults.ranges.map((r) => [r.minZ, r.layerMm, Math.round(r.outer * 0.7)]));
    // What changed for the print as a whole is given back to the handle.
    expect(of('handle').settings).toMatchObject({ ...before.of('handle').settings, wall_loops: '3', sparse_infill_density: '100%', brim_type: 'no_brim' });
    expect(of('handle').ranges).toEqual(before.of('handle').ranges);
    const speed = (o: ReturnType<typeof before.of>, g = before.plan) => [o.settings.outer_wall_speed ?? g.globalSettings.outer_wall_speed ?? g.process.settings.outer_wall_speed].flat()[0];
    expect(speed(of('handle'), plan)).toBe(speed(before.of('handle')));
  });
  it('gives one part its own', () => {
    const s = set(), { of } = s.plan({ all: {}, parts: { [s.idOf('stamp')]: { wall_loops: '4' } } });
    expect([of('stamp'), of('cutter')].map((o) => o.settings.wall_loops)).toEqual(['4', '3']);
  });
  it('prints with layer heights of one’s own, whole layers from one height to the next, and then without the recipe for cutters', () => {
    for (const nozzle of [0.4, 0.2]) {
      const s = set(nozzle), [layer, fine] = nozzle === 0.4 ? [0.24, 0.1] : [0.12, 0.05], { of, plan } = s.plan(all({ layer_height: String(layer), fine_layer_height: String(fine) }));
      expect([plan.structuralLayerMm, plan.precisionLayerMm, plan.globalSettings.layer_height]).toEqual([layer, fine, String(layer)]);
      expect(of('cutter').recipe).toBeUndefined();
      for (const kind of ['stamp', 'cutter']) for (const r of of(kind).ranges) {
        expect(r.layerHeightMm).toBeLessThanOrEqual((r.cls === 'precision' ? fine : layer)! + 1e-9);
        if (r.minZ > 0) expect(r.layers * r.layerHeightMm).toBeCloseTo(r.maxZ - r.minZ, 6);
      }
      if (nozzle === handlePrintDefaults.nozzleMm) expect(of('handle').settings.layer_height).toBe(String(handlePrintDefaults.normalLayerMm));
    }
    // A height that this nozzle cannot print waits for one that can.
    const s = set(0.2);
    expect(s.plan(all({ layer_height: '0.28' })).plan).toEqual(s.plan(NO_CHANGES).plan);
  });
  it('lets every part have its own layers without a prime tower', () => {
    const s = set(0.4, 2), heights = (own: OwnChanges) => { const { of } = s.plan(own); return ['stamp', 'cutter'].map((k) => of(k).ranges.map((r) => r.maxZ)); };
    const [stamp, cutter] = heights(NO_CHANGES), [mine, blade] = heights(all({ enable_prime_tower: '0' }));
    expect(cutter!.slice(0, stamp!.length - 1)).toEqual(stamp!.slice(0, -1));
    expect(blade).toEqual(cutterPrintDefaults.ranges.map((r) => r.maxZ));
    expect(mine).not.toEqual(blade!.slice(0, mine!.length));
  });
  it('shows what the parts print with, without the handle', () => {
    const s = set(), { plan } = s.plan(NO_CHANGES), now = settingsNow(plan, {}, fixedIds(s.p));
    expect(now.all).toMatchObject({ wall_loops: '3', sparse_infill_density: '100%', sparse_infill_pattern: 'zig-zag', brim_type: 'auto_brim', speed: '1' });
    expect(Object.keys(now.parts).sort()).toEqual([s.idOf('stamp'), s.idOf('cutter')].sort());
    expect(settingsNow(s.plan({ all: {}, parts: { [s.idOf('stamp')]: { wall_loops: '4' } } }).plan, {}, fixedIds(s.p)).all.wall_loops).toBeNull();
    expect(holdsCookieParts(s.p)).toBe(true);
  });
  it('is used by every way of saving: what is kept for a design is in its plan', () => {
    const s = set();
    changeOwn(designSubject(s.p), null, 'wall_loops', '6');
    expect(s.plan().of('stamp').settings.wall_loops).toBe('6');
    changeOwn(designSubject(s.p), null, 'wall_loops', null);
    expect(ownOf(designSubject(s.p))).toBe(NO_CHANGES);
  });
});

describe('what this browser remembers', () => {
  it('takes only names and values it knows', () => {
    expect(readChanges({ all: { wall_loops: '4', nonsense: '1', post_process: 'x', brim_type: 'sideways', sparse_infill_density: '20', layer_height: '1e9', speed: '0.7' }, parts: { a: { wall_loops: '2', speed: '0.7' }, b: { speed: '0.7' }, c: 3 } }))
      .toEqual({ all: { wall_loops: '4', speed: '0.7' }, parts: { a: { wall_loops: '2' } } });
    for (const raw of [null, 3, 'x', [], { all: [] }, { parts: null }]) expect(readChanges(raw)).toEqual(NO_CHANGES);
    expect(readRemembered([['design 1', { all: { wall_loops: '4' } }], ['design 2', {}], 5, [3, {}]])).toEqual([['design 1', { all: { wall_loops: '4' }, parts: {} }]]);
  });
  it('keeps the changes of each design, the newest ones when they are too many', () => {
    for (let i = 0; i <= ownPrintDefaults.remembered; i++) setOwn(`design ${i}`, all({ wall_loops: '4' }));
    expect([useOwnPrint.getState().of.size, ownOf('design 0'), ownOf('design 1').all.wall_loops]).toEqual([ownPrintDefaults.remembered, NO_CHANGES, '4']);
    expect(readRemembered(JSON.parse(kept.get('charm-studio:print-changes:v1')!))).toHaveLength(ownPrintDefaults.remembered);
  });
  it('keeps settings under a name, once each', () => {
    expect(saveMine({ name: ' ', values: {} })).toMatch(/name/);
    expect(saveMine({ name: 'Strong', values: { wall_loops: '4' }, profile: { kind: 'design', id: 'balanced' } })).toBeNull();
    expect(saveMine({ name: 'strong', values: { wall_loops: '5' } })).toBeNull();
    expect(readMine(JSON.parse(kept.get('charm-studio:print-settings:v1')!))).toEqual([{ name: 'strong', values: { wall_loops: '5' } }]);
    removeMine('strong');
    expect(useOwnPrint.getState().mine).toEqual([]);
    for (let i = 0; i < ownPrintDefaults.mine; i++) saveMine({ name: `Set ${i}`, values: {} });
    expect(saveMine({ name: 'One more', values: {} })).toMatch(/room for 50/);
  });
});
