import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { handlePrintDefaults, handleSeatMm } from '@charm-studio/defaults';
import { rect } from '@charm-studio/contours';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { buildHandlesProject, geometryPackage, HANDLES_FILE, plateHandlesOf, type PartMesh } from '../src';

const block = (x: number, w: number, h: number): PartMesh => {
  const a = x - w / 2, b = x + w / 2, c = -w / 2, d = w / 2;
  return { positions: [a, c, 0, b, c, 0, b, d, 0, a, d, 0, a, c, h, b, c, h, b, d, h, a, d, h], indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] };
};
const ranges = (xml: string) => [...xml.matchAll(/<object id="(\d+)">([\s\S]*?)<\/object>/g)].map((o) => ({ object: Number(o[1]),
  at: [...o[2]!.matchAll(/<range min_z="([^"]+)" max_z="([^"]+)">([\s\S]*?)<\/range>/g)].map((m) => [Number(m[1]), Number(m[2]), Number(/layer_height">([^<]+)</.exec(m[3]!)![1])]) }));

describe('handles with print settings', () => {
  it('prints in PLA Tough+ with 0.4 mm: fine layers inside the stamp, normal ones above, nothing fine on a flat handle', () => {
    const s = new DocumentStore(createProject('Handles'));
    commands.addHandles(s, [{ revision: 'V7.1', at: [0, 0] }, { revision: 'V7.1', sizeMm: 20, at: [30, 0] }, { revision: 'V7.1F', at: [60, 0] }]);
    const [a, b, c] = s.project.rootIds;
    const meshes = new Map([[a!, block(0, 15, 17.22)], [b!, block(30, 20, 22.22)], [c!, block(60, 15, 15.1)]]);
    const r = buildHandlesProject({ project: s.project, catalog: cat, presets: bambuPresets, meshes, plateOf: new Map([[a!, 0], [b!, 0], [c!, 0]]) });
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    const z = unzipSync(r.bytes);
    const cfg = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Record<string, unknown>;
    expect(cfg).toMatchObject({ printer_settings_id: 'Bambu Lab A1 0.4 nozzle', print_settings_id: '0.20mm Standard @BBL A1', filament_settings_id: ['Bambu PLA Tough+ @BBL A1'], sparse_infill_density: '100%', wall_loops: '3', enable_support: '0' });
    // R23.5 section 4 on every handle, the flat one too.
    const model = strFromU8(z['Metadata/model_settings.config']!);
    for (const setting of ['key="resolution" value="0.004"', 'key="slice_closing_radius" value="0.010"', 'key="sparse_infill_density" value="100%"']) expect(model.split(setting)).toHaveLength(4);
    const at = ranges(strFromU8(z['Metadata/layer_config_ranges.xml']!));
    const top = (o: number) => at.find((x) => x.object === o)?.at ?? [];
    for (const [o, h] of [[1, 17.22], [2, 22.22]] as const) {
      const [fine, rest] = top(o);
      expect(fine).toEqual([0, handleSeatMm, handlePrintDefaults.fineLayerMm]);
      expect(rest![0]).toBe(handleSeatMm);
      expect(rest![1]).toBeCloseTo(h, 5);
      expect(rest![2]).toBeGreaterThan(0.19);
      expect(rest![2]).toBeLessThanOrEqual(0.2);
    }
    expect(top(3).every((x) => x[2]! > 0.19)).toBe(true);
    // Whole fine layers end on the lug (0.68), the ribs (1.00) and the stamp's back (2.12).
    for (const h of [0.68, 1, handleSeatMm]) expect(((h - 0.2) / handlePrintDefaults.fineLayerMm) % 1).toBeCloseTo(0, 6);
  });

  it('beside a cookie set the handles get a file of their own, and the shapes stay shapes only', () => {
    const s = new DocumentStore(createProject('Set'));
    commands.addCookieSet(s, { name: 'Box', artwork: { detail: [rect(-5, -5, 5, 5)], silhouette: [rect(-20, -20, 20, 20)], source: null }, hole: true, handle: true });
    const meshes = new Map(s.project.rootIds.map((id, i) => [id, block(i * 60, 15, 17.22)]));
    const ids = plateHandlesOf(s.project);
    expect(ids).toHaveLength(1);
    const r = buildHandlesProject({ project: s.project, catalog: cat, presets: bambuPresets, meshes });
    if (!r.ok) throw new Error('handles');
    const zip = unzipSync(geometryPackage(s.project, [...meshes], { ids, bytes: r.bytes }));
    expect(Object.keys(zip).sort()).toEqual([HANDLES_FILE, 'A1-GeometryOnly.3mf', 'Targets.json', 'X2D-GeometryOnly.3mf'].sort());
    expect(strFromU8(unzipSync(zip['A1-GeometryOnly.3mf']!)['3D/3dmodel.model']!)).not.toContain('handle');
    expect(strFromU8(zip['Targets.json']!)).toContain('It has not been sliced');
  });
});
