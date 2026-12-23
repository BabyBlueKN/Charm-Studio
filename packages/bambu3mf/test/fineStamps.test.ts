import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { fineStampDefaults } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { rect } from '@charm-studio/contours';
import { buildFineStampProject, fineStampProblem, stampsOf, type PartMesh } from '../src';
import { fineStampRanges } from '../src/fineStampRules';

const attrs = (tag: string) => Object.fromEntries([...tag.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
/** Height ranges of one object in a Bambu layer_config_ranges.xml. */
const rangesIn = (xml: string) =>
  [...xml.matchAll(/<range ([^>]*)>([\s\S]*?)<\/range>/g)].map((m) => {
    const a = attrs(m[1]!);
    return { minZ: Number(a.min_z), maxZ: Number(a.max_z), settings: Object.fromEntries([...m[2]!.matchAll(/<option opt_key="([^"]+)">([^<]*)</g)].map((o) => [o[1]!, o[2]!])) };
  });
const perObject = (xml: string) => [...xml.matchAll(/<object [^>]*>([\s\S]*?)<\/object>/g)].map((m) => rangesIn(m[1]!));

function box(cx: number, w: number, h: number): PartMesh {
  const a = cx - w / 2, b = cx + w / 2, c = -w / 2, d = w / 2;
  return {
    positions: [a, c, 0, b, c, 0, b, d, 0, a, d, 0, a, c, h, b, c, h, b, d, h, a, d, h],
    indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
  };
}

function sets(count = 1, width = 40, height = 7) {
  const s = new DocumentStore(createProject('Fine'));
  for (let i = 0; i < count; i++) commands.addCookieSet(s, { name: `Box ${i + 1}`, artwork: { detail: [rect(-5, -5, 5, 5)], silhouette: [rect(-20, -20, 20, 20)], source: null } });
  const meshes = new Map(s.project.rootIds.map((id, i) => [id, box(i * 3, width, s.project.nodes[id]!.kind === 'stamp' ? height : 17)]));
  return { s, stamps: stampsOf(s.project), run: () => buildFineStampProject({ project: s.project, catalog: cat, presets: bambuPresets, meshes }) };
}

describe('stamps for an X2D with 0.2 and 0.4 mm nozzles', () => {
  it('uses exactly the layer recipe of the R23.5 standard', () => {
    const ref = perObject(readFileSync('reference/charm-cookie-cutter/R23.5/Stamp_source_ranges.xml', 'utf8'));
    expect(ref.length).toBeGreaterThan(0);
    for (const r of ref) expect(fineStampDefaults.rangesFor2mmHole).toEqual(r);
  });

  it('has its own table for the 2.50 mm hole of V7.1, with whole layers the 0.4 mm nozzle can print', () => {
    const text = readFileSync('reference/charm-cookie-cutter/V7.1/STANDARD.md', 'utf8').split('## Layers of a stamp for two nozzles')[1]!.split('\n## ')[0]!;
    const table = [...text.matchAll(/^\| ([\d.]+)–([\d.]+) \| ([\d.]+) \|/gm)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])]);
    const backing = fineStampDefaults.ranges.filter((r) => r.maxZ <= 4);
    expect(backing.map((r) => [r.minZ, r.maxZ, Number(r.settings.layer_height)])).toEqual(table);
    for (const [from, to, h] of table as [number, number, number][]) {
      expect((to - from) / h).toBeCloseTo(Math.round((to - from) / h), 6);
      expect(h).toBeGreaterThanOrEqual(0.08);
      expect(h).toBeLessThanOrEqual(0.28);
    }
    // A layer ends at the floor of the hole, and one layer of 0.20 mm closes it.
    expect(table).toContainEqual([2.5, 2.7, 0.2]);
    // The picture and the last 0.40 mm of the backing are those of R23.5.
    expect(fineStampDefaults.ranges.filter((r) => r.minZ >= 3.6)).toEqual(fineStampDefaults.rangesFor2mmHole.filter((r) => r.minZ >= 3.6));
  });

  it('gives an older stamp with a 2.00 mm hole the table of R23.5, and refuses both on one plate', () => {
    const t = sets(2), depth = (id: string, depthMm: number) => { const n = t.s.project.nodes[id]!; if (n.kind !== 'stamp') throw new Error('not a stamp'); return { ...n, settings: { ...n.settings, recess: { ...n.settings.recess, enabled: true, depthMm } } }; };
    const [a, b] = t.stamps as [string, string], with2 = (x: number, y: number) => ({ ...t.s.project, nodes: { ...t.s.project.nodes, [a]: depth(a, x), [b]: depth(b, y) } });
    expect(fineStampRanges(with2(2.5, 2.5), t.stamps)).toBe(fineStampDefaults.ranges);
    expect(fineStampRanges(with2(2, 2), t.stamps)).toBe(fineStampDefaults.rangesFor2mmHole);
    expect(fineStampRanges(with2(2, 2.5), t.stamps)).toBeNull();
  });

  it('writes the project the two-nozzle slicer accepts', () => {
    const t = sets(2);
    const r = t.run();
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    const z = unzipSync(r.bytes);
    const cfg = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Record<string, string | string[]>;
    expect(cfg).toMatchObject({
      printer_model: 'Bambu Lab X2D', printer_variant: '0.4', printer_settings_id: 'Bambu Lab X2D 0.4 nozzle', nozzle_diameter: ['0.4', '0.4'],
      filament_settings_id: ['Bambu PLA Tough+ @BBL X2D 0.4 nozzle', 'Bambu PLA Tough+ @BBL X2D 0.4 nozzle'], filament_map: ['2', '1'],
      sparse_infill_density: '100%', enable_support: '0', enable_prime_tower: '0', precise_z_height: '0', print_sequence: 'by layer',
    });
    // Bambu Studio halves the first layers without these (measured with real slices).
    expect(cfg).toMatchObject({ extruder_nozzle_count: ['1', '1'], extruder_nozzle_slot: ['0', '1'], extruder_nozzle_volume_type: ['Standard', 'Standard'], filament_nozzle_map: ['2', '1'] });
    expect((cfg.different_settings_to_system as string[])[0]).not.toContain('nozzle_map');
    // One value per process variant, like the profile itself.
    const variants = (cfg.outer_wall_speed as string[]).length;
    expect(cfg.bridge_speed).toEqual(Array(variants).fill('18'));
    expect(cfg.initial_layer_infill_speed).toEqual(Array(variants).fill('55'));
    // Only the stamps, each changing filament exactly at the top of the backing.
    expect(r.summary.plates).toEqual([{ name: 'Stamps', objects: t.stamps.map((id) => t.s.project.nodes[id]!.name) }]);
    const ranges = perObject(strFromU8(z['Metadata/layer_config_ranges.xml']!));
    expect(ranges).toHaveLength(2);
    for (const o of ranges) {
      expect(o).toEqual(fineStampDefaults.ranges);
      for (const g of o) expect(g.settings.extruder).toBe(g.minZ < 4 ? '1' : '2');
    }
    expect(r.issues.some((i) => i.severity === 'warning' && /not directly in Bambu Studio/.test(i.message))).toBe(true);
  });

  it('leaves the open project unchanged', () => {
    const t = sets();
    const before = JSON.stringify(t.s.project);
    expect(t.run().ok).toBe(true);
    expect(JSON.stringify(t.s.project)).toBe(before);
  });

  it('refuses stamps the recipe was not made for', () => {
    const tall = sets(1, 40, 7.5).run();
    expect(tall.ok).toBe(false);
    const t = sets();
    const id = t.stamps[0]!, n = t.s.project.nodes[id]!;
    if (n.kind !== 'stamp') throw new Error('not a stamp');
    const withSettings = (x: Partial<typeof n.settings>) => ({ ...t.s.project, nodes: { ...t.s.project.nodes, [id]: { ...n, settings: { ...n.settings, ...x } } } });
    expect(fineStampProblem(t.s.project, id)).toBeNull();
    expect(fineStampProblem(withSettings({ detailMm: 2 }), id)).toContain('under a 2 mm picture');
    expect(fineStampProblem(withSettings({ mode: 'emboss' }), id)).toContain('raised picture');
  });

  it('says so when the stamps do not fit on one plate', () => {
    const r = sets(5, 110).run();
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]!.message).toContain('do not fit');
  });
});
