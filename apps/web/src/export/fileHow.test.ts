import { describe, expect, it } from 'vitest';
import type { SlicerObject, SlicerSettings } from '@charm-studio/io';
import { howInFile, notFromFile } from './fileHow';

const WHOLE = { layer_height: '0.2', wall_loops: '2', top_shell_layers: '5', top_shell_thickness: '1', bottom_shell_layers: '3', bottom_shell_thickness: '0', sparse_infill_density: '10%', sparse_infill_pattern: 'gyroid', brim_type: 'auto_brim', brim_width: '5', ironing_type: 'no ironing', enable_support: '1', support_type: 'tree(auto)', support_style: 'tree_hybrid', support_threshold_angle: '25', support_top_z_distance: '0.2', outer_wall_speed: '200' };
const file = (object: Record<string, string>, part: Record<string, string> = {}, whole: Record<string, string> = WHOLE): Pick<SlicerSettings, 'project' | 'objects'> => ({
  project: new Map(Object.entries(whole)),
  objects: new Map([['7', { settings: new Map(Object.entries(object)), parts: new Map([['1', { kind: 'normal_part', settings: new Map(Object.entries(part)) }]]) } as unknown as SlicerObject]]),
});

describe('how a part prints by the word of its file', () => {
  it('is what was set for it, else what counts for the whole file', () => {
    expect(howInFile(file({ layer_height: '0.12', brim_type: 'outer_only', brim_width: '15' }, { wall_loops: '4' }), '7', '1')).toEqual({ support: true, own: {
      layer_height: '0.12', wall_loops: '4', top_shell_layers: '9', bottom_shell_layers: '3', sparse_infill_density: '10%', sparse_infill_pattern: 'gyroid', brim_type: 'outer_only', brim_width: '15',
      support_type: 'tree(auto)', support_style: 'tree_hybrid', support_threshold_angle: '25', support_top_z_distance: '0.2',
    } });
    // An object that the file says nothing of.
    expect(howInFile(file({}), '8', '1').own).toMatchObject({ layer_height: '0.2', top_shell_layers: '5' });
  });
  it('says nothing of the kind of support where there is none', () => {
    const { own, support } = howInFile(file({ enable_support: '0' }), '7', '1');
    expect([support, Object.keys(own).filter((k) => k.startsWith('support'))]).toEqual([false, []]);
  });
  it('leaves out what this app does not know, and what is no value at all', () => {
    const own = howInFile(file({}, {}, { layer_height: 'nil', wall_loops: '-3', sparse_infill_density: '15', sparse_infill_pattern: '<b>', brim_type: 'brim_ears', brim_width: '5' }), '7', '1').own;
    expect(own).toEqual({ sparse_infill_density: '15%' });
  });
  it('names what the list has no place for', () => {
    const none = { ranges: new Map(), events: [], layers: new Map(), ears: new Map() };
    expect(notFromFile(none, false)).toBeNull();
    expect(notFromFile({ ...none, layers: new Map([[1, [0, 0.2]]]) }, true)).toBe('Not taken from it: painted support, layer heights that follow the shape. To print with them, open this file by itself with Open.');
  });
});
