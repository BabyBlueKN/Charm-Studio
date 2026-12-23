import { describe, expect, it } from 'vitest';
import { readSlicerSettings, SLICER_LIMITS } from '../src';

const read = (files: Record<string, string>, others: string[] = []) =>
  readSlicerSettings(new Map(Object.entries(files).map(([k, v]) => [k, new TextEncoder().encode(v)])), [...Object.keys(files), ...others]);
const PROJECT = 'Metadata/project_settings.config', MODEL = 'Metadata/model_settings.config', RANGES = 'Metadata/layer_config_ranges.xml', EVENTS = 'Metadata/custom_gcode_per_layer.xml';

describe('print settings kept in a 3MF (W-26d)', () => {
  it('reads the project, objects, parts, plates, heights and events', () => {
    const s = read({
      [PROJECT]: '{"layer_height":"0.2","wall_loops":3,"filament_colour":["#FFFFFF","#000000"],"nested":{"a":1}}',
      [MODEL]: '<config><object id="3"><metadata key="wall_loops" value="5"/><part id="2" subtype="modifier_part"><metadata key="sparse_infill_density" value="50%"/></part><metadata key="brim_type" value="no_brim"/></object><plate><metadata key="plater_name" value="A &amp; &#66;"/><model_instance><metadata key="object_id" value="3"/><metadata key="instance_id" value="1"/></model_instance></plate></config>',
      [RANGES]: '<objects><object id="2"><range min_z="1" max_z="2"><option opt_key="layer_height">0.1</option></range></object></objects>',
      [EVENTS]: '<custom_gcodes_per_layer><plate><plate_info id="2"/><layer top_z="3.2" type="1" gcode="M400"/><layer top_z="4" type="2" color="#00FF00" gcode="tool_change"/></plate></custom_gcodes_per_layer>',
    }, ['Metadata/plate_1.gcode'])!;
    expect([...s.project]).toEqual([['layer_height', '0.2'], ['wall_loops', '3'], ['filament_colour', ['#FFFFFF', '#000000']]]);
    expect([...s.objects.get('3')!.settings]).toEqual([['wall_loops', '5'], ['brim_type', 'no_brim']]);
    expect(s.objects.get('3')!.parts.get('2')).toEqual({ kind: 'modifier_part', settings: new Map([['sparse_infill_density', '50%']]) });
    expect(s.plates).toEqual([{ settings: new Map([['plater_name', 'A & B']]), items: [{ object: '3', instance: 1 }] }]);
    expect(s.ranges.get(2)).toEqual([{ minZ: 1, maxZ: 2, settings: new Map([['layer_height', '0.1']]) }]);
    expect(s.events).toEqual([{ plate: 2, z: 3.2, kind: 'pause', code: 'M400', filament: 0, message: '' }, { plate: 2, z: 4, kind: 'filament', code: '', filament: 0, message: '' }]);
    expect(s.others).toEqual(['sliced']);
    expect(s.problems).toEqual([]);
  });

  it('says nothing when the file has nothing about printing', () => {
    expect(read({})).toBeNull();
    expect(read({ [PROJECT]: '{}' })).toBeNull();
  });

  it('names a damaged text, uses nothing from it, and keeps the others', () => {
    const s = read({ [PROJECT]: '{"layer_height":"0.2"', [MODEL]: '<config><object id="1"><metadata key="wall_loops" value="9"/></object><plate', [RANGES]: '<objects><object id="1"><range min_z="0" max_z="1"><option opt_key="wall_loops">2</option></range></object></objects>' })!;
    expect(s.problems).toEqual(['damaged']);
    expect([s.project.size, s.objects.size, s.plates.length, s.ranges.size]).toEqual([0, 0, 0, 1]);
  });

  it('refuses document types and entities of the file', () => {
    const s = read({ [MODEL]: '<!DOCTYPE x [<!ENTITY a SYSTEM "file:///etc/passwd">]><config><object id="1"><metadata key="name" value="&a;"/></object></config>' })!;
    expect(s.problems).toEqual(['damaged']);
    expect(s.objects.size).toBe(0);
  });

  it('does not let names from a file reach into the program', () => {
    const s = read({ [PROJECT]: '{"__proto__":{"polluted":"1"},"constructor":"x","a b":"1","ok":"1"}', [MODEL]: '<config><object id="__proto__" __proto__="1"><metadata key="toString" value="1"/></object></config>' })!;
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(s.project.get('ok')).toBe('1');
    expect(s.project.has('a b')).toBe(false);
    expect(s.objects.get('__proto__')!.settings.get('toString')).toBe('1');
  });

  it('limits sizes and counts, and takes no longer for a hostile text than for a long one', () => {
    expect(readSlicerSettings(new Map([[PROJECT, 'large' as const]]), [PROJECT])!.problems).toEqual(['large']);
    expect(readSlicerSettings(new Map([[PROJECT, new Uint8Array(SLICER_LIMITS.fileBytes + 1)]]), [])!.problems).toEqual(['large']);
    expect(read({ [PROJECT]: JSON.stringify(Object.fromEntries(Array.from({ length: SLICER_LIMITS.keys + 1 }, (_, i) => ['k' + i, '1']))) })!.problems).toEqual(['damaged']);
    expect(read({ [MODEL]: '<config>' + '<plate></plate>'.repeat(SLICER_LIMITS.plates + 1) + '</config>' })!.problems).toEqual(['damaged']);
    const start = performance.now();
    for (const text of ['<'.repeat(4e6), '<a ' + 'b="1" '.repeat(6e5), '<a ' + 'b'.repeat(4e6) + '>', '<a ' + ' '.repeat(4e6) + '>', '<a x="' + '&amp'.repeat(1e6) + '"/>', '<!--'.repeat(1e6)]) read({ [MODEL]: text });
    expect(performance.now() - start).toBeLessThan(5000);
  });

  it('keeps the settings of a part under its object, whatever order they come in', () => {
    const s = read({ [MODEL]: '<config><part id="9"><metadata key="wall_loops" value="1"/></part><object id="1"/><metadata key="wall_loops" value="7"/></config>' })!;
    expect([...s.objects.get('1')!.settings]).toEqual([]);
  });
  it('reads layer heights that follow the shape and brim ears, and names a list it cannot trust', () => {
    const both = (layers: string, ears: string) => read({ 'Metadata/layer_heights_profile.txt': layers, 'Metadata/brim_ear_points.txt': ears })!;
    const good = both('object_id=1|0;0.2;4;0.28;9;0.2\nobject_id=3|0;0.1;5;0.1\n', 'brim_points_format_version=1\nobject_id=2|-20 -10 -2.5 8 -1 20 10 -2.5 6 -1\n');
    expect([...good.layers]).toEqual([[1, [0, 0.2, 4, 0.28, 9, 0.2]], [3, [0, 0.1, 5, 0.1]]]);
    expect([...good.ears]).toEqual([[2, [[-20, -10, -2.5, 8], [20, 10, -2.5, 6]]]]);
    expect(good.others).toEqual([]);
    for (const l of ['object_id=1|0;0.2;4', 'object_id=1|4;0.2;0;0.2', 'object_id=1|0;0;4;0.2', 'object_id=1|0;0.2;4;x', 'object_id=1|0;0.2;1e9;0.2', 'nothing', `object_id=1|${'1;1;'.repeat(30000)}`]) expect([both(l, '').layers.size, both(l, '').others]).toEqual([0, ['layer-profile']]);
    for (const e of ['object_id=1|1 1 1 1 -1', 'brim_points_format_version=1\nobject_id=1|1 1 1', 'brim_points_format_version=1\nobject_id=1|1 1 NaN 1 -1']) expect([both('', e).ears.size, both('', e).others]).toEqual([0, ['brim-ears']]);
  });
});
