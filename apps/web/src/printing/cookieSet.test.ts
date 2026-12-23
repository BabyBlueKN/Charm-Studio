import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { filamentById, makeSetup, printerById, slotFor } from '@charm-studio/catalog';
import { rect } from '@charm-studio/contours';
import { handlePrintDefaults, handleSeatMm } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel';
import { EXPORT_QUALITIES, STANDARD_PART_SETTINGS, type ExportQuality } from './exportQuality';

// The page starts workers when it loads; planning needs none.
vi.stubGlobal('Worker', class { postMessage(): void { /* nothing runs */ } addEventListener(): void { /* nothing runs */ } terminate(): void { /* nothing runs */ } });
let app: typeof import('./printing');
beforeAll(async () => { app = await import('./printing'); }, 60_000);

const TOP: Record<string, number> = { stamp: 7, cutter: 17, handle: 17.22 };
/** The plan of a set (cutter, stamp and handle, side by side on one plate), as its saved file gets it. */
function plan(quality: ExportQuality, { printer = 'N2S', nozzle = 0.4, colours = 1 } = {}) {
  const s = new DocumentStore(createProject('Set')), tough = filamentById(cat, 'GFA10')!;
  commands.setPrinter(s, makeSetup(printerById(cat, printer)!, nozzle));
  commands.addCookieSet(s, { name: 'Box', artwork: { detail: [rect(-5, -5, 5, 5)], silhouette: [rect(-20, -20, 20, 20)], source: null }, hole: true, handle: true });
  const ids = s.project.rootIds.slice(), slots = tough.colours.slice(0, colours).map((c) => commands.addFilament(s, slotFor(tough, c)));
  commands.assignFilament(s, ids, slots[0]!);
  if (slots[1]) commands.assignFilament(s, ids.filter((id) => s.project.nodes[id]!.kind === 'cutter'), slots[1]);
  const results = new Map(ids.map((id, i) => [id, { id, meshKey: id, bounds: { min: [i * 60 - 80, -20, 0], max: [i * 60 - 40, 20, TOP[s.project.nodes[id]!.kind]!] } } as unknown as NodeResult]));
  app.usePrinting.setState({ exportQuality: quality });
  const r = app.planFor(s.project, results, cat);
  if (!r?.ok) throw new Error(r?.error ?? 'no plan');
  return { of: (role: string) => r.plan.objects.find((o) => o.role === role)!, plan: r.plan };
}
const WITH_SETTINGS = EXPORT_QUALITIES.map((q) => q.id).filter((q) => q !== 'shapes');

describe('what the parts of a cookie set are printed with', () => {
  it.each(WITH_SETTINGS)('%s: the cutter’s last 5 mm and the picture are finer than the walls and backing', (q) => {
    for (const printer of ['N2S', 'N6']) for (const nozzle of [0.4, 0.2]) {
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
