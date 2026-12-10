import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { weld, writeBambu3mf, xmlEscape, type ObjectInput, type ProjectInput } from '../src';

/** A closed cube made of 12 triangles with each face's vertices repeated (like an exported tessellation). */
function cube(s: number): { positions: number[]; indices: number[] } {
  const c = [[0, 0, 0], [s, 0, 0], [s, s, 0], [0, s, 0], [0, 0, s], [s, 0, s], [s, s, s], [0, s, s]];
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const positions: number[] = [];
  const indices: number[] = [];
  for (const f of faces) {
    const b = positions.length / 3;
    for (const v of f) positions.push(...c[v]!);
    indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return { positions, indices };
}

const obj = (name: string, over: Partial<ObjectInput> = {}): ObjectInput => ({
  name,
  mesh: weld(cube(10).positions, cube(10).indices),
  position: [100, 120, 0],
  filament: 1,
  settings: {},
  ranges: [],
  ...over,
});

const project = (over: Partial<ProjectInput> = {}): ProjectInput => ({
  objects: [obj('A & "B"', { settings: { layer_height: '0.12', outer_wall_speed: ['60'] }, ranges: [{ minZ: 4, maxZ: 7, settings: { layer_height: '0.06' } }] }), obj('Handle', { filament: 2 })],
  plates: [{ name: 'Plate 1', objects: [0] }, { name: 'Plate <2>', objects: [1] }],
  projectSettings: { filament_colour: ['#FFFFFF', '#000000'], layer_height: '0.2' },
  bambuVersion: '02.09.02.62',
  title: 'Test',
  ...over,
});

const files = (p: ProjectInput) => {
  const z = unzipSync(writeBambu3mf(p));
  return Object.fromEntries(Object.entries(z).map(([k, v]) => [k, strFromU8(v)]));
};

describe('weld', () => {
  it('merges repeated vertices into a closed mesh and drops collapsed triangles', () => {
    const c = cube(10);
    const m = weld(c.positions, c.indices);
    expect(m.positions.length / 3).toBe(8);
    expect(m.indices.length / 3).toBe(12);
    // Every edge is shared by exactly two triangles.
    const edges = new Map<string, number>();
    for (let t = 0; t < m.indices.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const a = m.indices[t + k]!, b = m.indices[t + ((k + 1) % 3)]!;
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    expect([...edges.values()].every((n) => n === 2)).toBe(true);
    const collapsed = weld([0, 0, 0, 0, 0, 0, 1, 0, 0], [0, 1, 2]);
    expect(collapsed.indices.length).toBe(0);
  });
});

describe('writeBambu3mf', () => {
  it('writes the parts Bambu Studio reads: objects, plates, per-object and height-range settings, project config', () => {
    const f = files(project());
    expect(Object.keys(f).sort()).toEqual([
      '3D/3dmodel.model',
      '3D/Objects/object_1.model',
      '3D/Objects/object_3.model',
      '3D/_rels/3dmodel.model.rels',
      'Metadata/layer_config_ranges.xml',
      'Metadata/model_settings.config',
      'Metadata/project_settings.config',
      'Metadata/slice_info.config',
      '[Content_Types].xml',
      '_rels/.rels',
    ]);
    expect(f['3D/3dmodel.model']).toContain('<metadata name="Application">BambuStudio-02.09.02.62</metadata>');
    expect(f['3D/3dmodel.model']).toContain('transform="1 0 0 0 1 0 0 0 1 100 120 0"');
    expect(f['3D/Objects/object_1.model']!.match(/<vertex /g)).toHaveLength(8);
    expect(f['3D/Objects/object_1.model']!.match(/<triangle /g)).toHaveLength(12);
    const ms = f['Metadata/model_settings.config'];
    expect(ms).toContain('<metadata key="name" value="A &amp; &quot;B&quot;"/>');
    expect(ms).toContain('<metadata key="extruder" value="2"/>');
    expect(ms).toContain('<metadata key="outer_wall_speed" value="60"/>');
    expect(ms).toContain('<metadata key="plater_name" value="Plate &lt;2&gt;"/>');
    expect(ms).toMatch(/plater_id" value="2"[\s\S]*object_id" value="4"/);
    expect(f['Metadata/layer_config_ranges.xml']).toContain('<object id="1">\n  <range min_z="4" max_z="7">\n   <option opt_key="layer_height">0.06</option>');
    expect(JSON.parse(f['Metadata/project_settings.config']!)).toEqual({ filament_colour: ['#FFFFFF', '#000000'], layer_height: '0.2' });
  });

  it('leaves out the height-range file when no object has ranges', () => {
    const f = files(project({ objects: [obj('A')], plates: [{ name: 'P', objects: [0] }] }));
    expect(f['Metadata/layer_config_ranges.xml']).toBeUndefined();
  });

  it('refuses invalid input with a readable message', () => {
    expect(() => writeBambu3mf(project({ objects: [], plates: [] }))).toThrow(/Nothing to export/);
    expect(() => writeBambu3mf(project({ objects: [obj('X', { mesh: { positions: [0, 0, 0], indices: [0, 0, 5] } })], plates: [{ name: 'P', objects: [0] }] }))).toThrow(/missing vertex/);
    expect(() => writeBambu3mf(project({ objects: [obj('X', { filament: 0 })], plates: [{ name: 'P', objects: [0] }] }))).toThrow(/no filament/);
    expect(() => writeBambu3mf(project({ objects: [obj('X', { ranges: [{ minZ: 2, maxZ: 2, settings: {} }] })], plates: [{ name: 'P', objects: [0] }] }))).toThrow(/empty height range/);
    expect(() => writeBambu3mf(project({ objects: [obj('X')], plates: [{ name: 'P', objects: [0] }, { name: 'Q', objects: [0] }] }))).toThrow(/more than one plate/);
    expect(() => writeBambu3mf(project({ objects: [obj('X')], plates: [{ name: 'P', objects: [3] }] }))).toThrow(/missing object/);
  });

  it('escapes XML special characters', () => {
    expect(xmlEscape(`<a href="x">&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&apos;&lt;/a&gt;');
  });
});
