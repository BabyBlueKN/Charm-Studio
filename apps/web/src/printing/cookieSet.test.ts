import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { filamentById, makeSetup, printerById, slotFor } from '@charm-studio/catalog';
import { rect } from '@charm-studio/contours';
import { cutterPrintDefaults, handlePrintDefaults, handleSeatMm } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, type Project, type StrategyKind } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel';
import { EXPORT_QUALITIES, STANDARD_PART_SETTINGS, type ExportQuality } from './exportQuality';

// The page starts workers when it loads; planning needs none.
vi.stubGlobal('Worker', class { postMessage(): void { /* nothing runs */ } addEventListener(): void { /* nothing runs */ } terminate(): void { /* nothing runs */ } });
let app: typeof import('./printing');
beforeAll(async () => { app = await import('./printing'); }, 60_000);

const TOP: Record<string, number> = { stamp: 7, cutter: 17, handle: 17.22 };
/** The plan of a set (cutter, stamp and handle, side by side on one plate), as its saved file gets it. */
interface Options { printer?: string; nozzle?: number; colours?: number; second?: string; tall?: number; strategy?: StrategyKind }
function set({ printer = 'N2S', nozzle = 0.4, colours = 1, second, tall, strategy }: Options = {}) {
  const s = new DocumentStore(createProject('Set')), tough = filamentById(cat, 'GFA10')!;
  commands.setPrinter(s, makeSetup(printerById(cat, printer)!, nozzle));
  commands.addCookieSet(s, { name: 'Box', artwork: { detail: [rect(-5, -5, 5, 5)], silhouette: [rect(-20, -20, 20, 20)], source: null }, hole: true, handle: true });
  const ids = s.project.rootIds.slice(), slots = tough.colours.slice(0, colours).map((c) => commands.addFilament(s, slotFor(tough, c))), other = second && filamentById(cat, second)!;
  if (other) slots.push(commands.addFilament(s, slotFor(other, other.colours[0]!)));
  if (strategy) commands.setOptimisation(s, { strategy, custom: null });
  commands.assignFilament(s, ids, slots[0]!);
  if (slots[1]) commands.assignFilament(s, ids.filter((id) => s.project.nodes[id]!.kind === 'cutter'), slots[1]);
  const results = new Map(ids.map((id, i) => [id, { id, meshKey: id, bounds: { min: [i * 60 - 80, -20, 0], max: [i * 60 - 40, 20, (s.project.nodes[id]!.kind === 'cutter' && tall) || TOP[s.project.nodes[id]!.kind]!] } } as unknown as NodeResult]));
  return { p: s.project, results, store: s };
}
function plan(quality: ExportQuality, options: Options = {}) {
  const { p, results } = set(options);
  app.usePrinting.setState({ exportQuality: quality });
  const r = app.planFor(p, results, cat);
  if (!r?.ok) throw new Error(r?.error ?? 'no plan');
  return { of: (role: string) => r.plan.objects.find((o) => o.role === role)!, plan: r.plan };
}
const WITH_SETTINGS = EXPORT_QUALITIES.map((q) => q.id).filter((q) => q !== 'shapes');

describe('what the parts of a cookie set are printed with', () => {
  it.each(WITH_SETTINGS)('%s: the cutter’s last 5 mm and the picture are finer than the walls and backing', (q) => {
    for (const printer of ['N2S', 'N6']) for (const nozzle of [0.4, 0.2]) {
      // That one has the recipe for 17 mm cutters, below.
      if (q === 'fine' && printer === 'N2S' && nozzle === 0.4) continue;
      const { of, plan: p } = plan(q, { printer, nozzle });
      const cutter = of('cutter').ranges, stamp = of('stamp').ranges, blade = cutter.at(-1)!, picture = stamp.at(-1)!;
      expect(blade).toMatchObject({ minZ: 12, maxZ: 17 });
      expect(picture).toMatchObject({ minZ: 4, maxZ: 7 });
      for (const r of [blade, picture]) {
        expect(r.layerHeightMm).toBeLessThan(Math.min(...cutter.slice(0, -1).map((x) => x.layerHeightMm)) - 0.01);
        expect(r.layerHeightMm).toBeGreaterThanOrEqual(p.machinePreset.layerHeightMm.min - 1e-6);
        // Whole layers from one boundary to the next.
        expect(r.layers * r.layerHeightMm).toBeCloseTo(r.maxZ - r.minZ, 6);
      }
    }
  });

  it.each(WITH_SETTINGS)('%s: a handle keeps its own recipe, and section 4', (q) => {
    for (const printer of ['N2S', 'N6']) {
      const handle = plan(q, { printer }).of('handle'), [seat, grip] = handle.ranges;
      expect(seat).toMatchObject({ minZ: 0, maxZ: handleSeatMm, layerHeightMm: handlePrintDefaults.fineLayerMm });
      expect(grip!.layerHeightMm).toBeGreaterThan(0.19);
      expect(grip!.layerHeightMm).toBeLessThanOrEqual(handlePrintDefaults.normalLayerMm);
      expect(handle.settings).toMatchObject({ ...STANDARD_PART_SETTINGS, brim_type: 'no_brim' });
    }
  });

  it('on a plate with two filaments a handle shares the layers of the other parts, and the user is told', () => {
    const { of } = plan('fine', { colours: 2 }), at = (role: string) => of(role).ranges.filter((r) => r.maxZ <= 7).map((r) => [r.minZ, r.maxZ, r.layerHeightMm]);
    expect(at('handle')).toEqual(at('cutter'));
    expect(of('handle').note).toMatch(/more than one filament/);
  });
});

describe('the recipe for 17 mm cutters (R23.5 section 4.1)', () => {
  const xml = readFileSync(new URL('../../../../reference/charm-cookie-cutter/R23.5/Cutter_A1_ranges.xml', import.meta.url), 'utf8');
  const asked = [...xml.matchAll(/<range min_z="([\d.]+)" max_z="([\d.]+)">([\s\S]*?)<\/range>/g)].map((m) => ({ minZ: Number(m[1]), maxZ: Number(m[2]), options: Object.fromEntries([...m[3]!.matchAll(/opt_key="([^"]+)">([^<]*)</g)].map((o) => [o[1]!, o[2]!])) }));
  const value = (v: string | string[] | undefined) => Number([v].flat()[0]);

  it('is the table of the standard, value for value', () => {
    expect(asked).toHaveLength(7);
    expect(cutterPrintDefaults.ranges.map((r) => [r.minZ, r.maxZ, r.layerMm, r.outer, r.inner, r.acceleration, r.wide])).toEqual(asked.map(({ minZ, maxZ, options: o }) => [minZ, maxZ, Number(o.layer_height), Number(o.outer_wall_speed), Number(o.inner_wall_speed), Number(o.outer_wall_acceleration), !!o.sparse_infill_line_width]));
    for (const { options: o } of asked) expect([o.top_surface_speed, o.internal_solid_infill_speed]).toEqual([o.outer_wall_speed, o.inner_wall_speed]);
  });

  it('is on the cutter with Fine detail, and on nothing else', () => {
    const { of } = plan('fine'), cutter = of('cutter');
    expect(cutter.ranges.map((r) => [r.minZ, r.maxZ, r.layerHeightMm])).toEqual(asked.map((r) => [r.minZ, r.maxZ, Number(r.options.layer_height)]));
    expect(cutter.ranges.reduce((n, r) => n + r.layers, 0)).toBe(91);
    for (const [i, r] of cutter.ranges.entries()) {
      const o = asked[i]!.options;
      for (const k of ['outer_wall_speed', 'top_surface_speed', 'inner_wall_speed', 'internal_solid_infill_speed'] as const) expect(value(r.settings[k]), k).toBe(Number(o[k]));
      expect(value(r.settings.sparse_infill_speed)).toBe(Number(o.inner_wall_speed));
      for (const k of ['sparse_infill_line_width', 'internal_solid_infill_line_width']) expect(r.settings[k] === undefined ? undefined : value(r.settings[k])).toBe(r.minZ >= 0.5 && r.maxZ <= 10 ? 0.56 : undefined);
    }
    expect(cutter.settings).toMatchObject({ ...STANDARD_PART_SETTINGS, bottom_shell_layers: '4', top_shell_layers: '6', top_shell_thickness: '1' });
    expect(cutter.note).toMatch(/not been tested in print/);
    for (const role of ['stamp', 'handle']) expect(of(role).recipe).not.toBe('cutter');
    expect(of('handle').ranges[0]).toMatchObject({ maxZ: handleSeatMm, layerHeightMm: handlePrintDefaults.fineLayerMm });
  });

  it.each<[string, ExportQuality, Options]>([
    ['Fast', 'fast', {}], ['Ultra', 'ultra', {}], ['another printer', 'fine', { printer: 'N6' }], ['another nozzle', 'fine', { nozzle: 0.2 }],
    ['another height', 'fine', { tall: 18 }], ['a choice on the Optimise page', 'fine', { strategy: 'max-detail' }],
  ])('is not used with %s', (_, q, options) => {
    const cutter = plan(q, options).of('cutter');
    expect(cutter.recipe).toBeUndefined();
    expect(cutter.settings.top_shell_thickness).not.toBe('1');
  });

  it('on a plate with two filaments keeps the layers of the plate, with the speeds of the recipe', () => {
    const { plan: p, of } = plan('fine', { colours: 2 }), layers = (role: string) => of(role).ranges.filter((r) => r.maxZ <= 7).map((r) => [r.minZ, r.maxZ, r.layerHeightMm]);
    expect(layers('cutter')).toEqual(layers('stamp'));
    expect(layers('cutter')).toEqual(layers('handle'));
    for (const r of of('cutter').ranges) expect(value(r.settings.outer_wall_speed)).toBe(Number(asked.find((a) => (r.minZ + r.maxZ) / 2 < a.maxZ)!.options.outer_wall_speed));
    expect(of('cutter').note).toMatch(/more than one filament.*not been tested in print/);
    // One acceleration for a whole file: only a file of cutters may have the cutter's.
    expect(p.globalSettings.outer_wall_acceleration).toBeUndefined();
  });

  it('keeps a PETG cutter at the flow the standard allows, and leaves other filaments and recipes alone', () => {
    const standard = readFileSync(new URL('../../../../reference/charm-cookie-cutter/R23.5/STANDARD.md', import.meta.url), 'utf8');
    expect(cutterPrintDefaults.petgFlowMm3S).toBe(Number(/PETG ceiling at ([\d.]+) mm³\/s/.exec(standard)![1]));
    const { p, results } = set({ second: 'GFG02' }), petg = p.printing.filaments.find((f) => f.type === 'PETG')!.id;
    app.usePrinting.setState({ exportQuality: 'fine' });
    const r = app.planFor(p, results, cat);
    expect(r?.ok && r.plan.maxFlow).toEqual({ [petg]: cutterPrintDefaults.petgFlowMm3S });
    expect(plan('fine', { colours: 2 }).plan.maxFlow).toEqual({});
    expect(plan('fast', { second: 'GFG02' }).plan.maxFlow).toBeUndefined();
  });

  it('a file of cutters alone has the slow outer walls all the way', () => {
    const { p, results } = set(), nodes = Object.fromEntries(Object.entries(p.nodes).map(([id, n]) => [id, p.rootIds.includes(id) && n.kind !== 'cutter' ? { ...n, visible: false } : n]));
    app.usePrinting.setState({ exportQuality: 'fine' });
    const r = app.planFor({ ...p, nodes } as Project, results, cat);
    expect(r?.ok && value(r.plan.globalSettings.outer_wall_acceleration)).toBe(1000);
  });
});

describe('handles and other filaments', () => {
  const plateOf = (p: Project, results: Map<string, NodeResult>, moves: { id: string; transform: { position: number[] } }[]) => {
    const wide = app.checkProject(p, results, cat).geometry.pitchMm;
    return Object.fromEntries(p.rootIds.map((id) => {
      const b = results.get(id)!.bounds!, to = moves.find((m) => m.id === id), dx = to ? to.transform.position[0]! - p.nodes[id]!.transform.position[0]! : 0;
      return [p.nodes[id]!.kind, Math.round(((b.min[0]! + b.max[0]!) / 2 + dx) / wide) + 0];
    }));
  };

  it('arranging puts the handle on a plate of its own when there is a second filament, and only then', () => {
    app.usePrinting.setState({ catalog: cat });
    const one = set(), a = app.planArrange(one.p, one.results)!;
    expect(a.plates).toHaveLength(1);
    expect(plateOf(one.p, one.results, a.moves)).toEqual({ stamp: 0, cutter: 0, handle: 0 });
    const two = set({ colours: 2 }), b = app.planArrange(two.p, two.results)!;
    expect(b.plates).toHaveLength(2);
    expect(b.used).toBe(2);
    expect(plateOf(two.p, two.results, b.moves)).toEqual({ stamp: 0, cutter: 0, handle: 1 });
  });

  it('knows which handles lose their layers', () => {
    const one = set(), two = set({ colours: 2 });
    expect(app.handlesSharing(one.p, one.results, cat)).toEqual([]);
    expect(app.handlesSharing(two.p, two.results, cat)).toEqual(two.p.rootIds.filter((id) => two.p.nodes[id]!.kind === 'handle'));
    const fine = set({ colours: 2, nozzle: 0.2 });
    expect(app.handlesSharing(fine.p, fine.results, cat)).toEqual([]);
  });

  it('knows when a stamp and a cutter share a plate with a filament each, and apart ends it', () => {
    app.usePrinting.setState({ catalog: cat });
    const one = set(), two = set({ colours: 2 });
    expect(app.sidesSharing(one.p, one.results, cat)).toBe(false);
    expect(app.sidesSharing(two.p, two.results, cat)).toBe(true);
    commands.setApart(two.store, true, two.p.printing.plates, []);
    expect(app.sidesSharing(two.store.project, two.results, cat)).toBe(false);
    // Only the handle in another filament: moving the handle is enough.
    const handle = set(), tough = filamentById(cat, 'GFA10')!, black = commands.addFilament(handle.store, slotFor(tough, tough.colours[1]!));
    commands.assignFilament(handle.store, handle.store.project.rootIds.filter((id) => handle.store.project.nodes[id]!.kind === 'handle'), black);
    expect(app.sidesSharing(handle.store.project, handle.results, cat)).toBe(false);
  });

  it('asks for the 0.4 mm nozzle only when there are handles and another one is chosen', () => {
    expect(app.handleNozzle(set().p, cat)).toBeNull();
    const small = set({ nozzle: 0.2 }).p;
    expect(app.handleNozzle(small, cat)?.nozzles.map((n) => n.diameterMm)).toEqual([0.4]);
    expect(app.handleNozzle(set({ nozzle: 0.2, printer: 'N6' }).p, cat)?.nozzles.map((n) => n.diameterMm)).toEqual([0.4, 0.4]);
    const nodes = Object.fromEntries(Object.entries(small.nodes).map(([id, n]) => [id, n.kind === 'handle' ? { ...n, visible: false } : n]));
    expect(app.handleNozzle({ ...small, nodes } as Project, cat)).toBeNull();
  });

  it('warns when filaments that need different plate temperatures share a plate, and names both', () => {
    const heat = (o: Options) => { const { p, results } = set(o); return app.exportReport(p, results, true, cat).issues.filter((i) => i.message.includes('plate temperatures')); };
    const found = heat({ second: 'GFG02' });
    expect(found).toHaveLength(1);
    expect(found[0]!.severity).toBe('warning');
    expect(found[0]!.message).toMatch(/PLA Tough\+ \(\d+ °C\) and .*PETG.* \(\d+ °C\)/);
    expect(heat({ colours: 2 })).toEqual([]);
    expect(heat({})).toEqual([]);
  });
});
