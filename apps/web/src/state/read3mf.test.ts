import { strToU8, zipSync } from 'fflate';
import { expect, test } from 'vitest';
import { read3mf } from './read3mf';

function file(contents: string) {
  return zipSync({ '3D/3dmodel.model': strToU8('<model unit="inch"><resources>' + contents +
    '</resources><build><item objectid="1" transform="0 1 0 -1 0 0 0 0 1 4 0 2"/></build></model>') });
}

test('component translation precedes build rotation, with inches and reflected winding', () => {
  const { shapes, ignored } = read3mf(file(`
    <object id="1"><components><component objectid="2" transform="-1 0 0 0 1 0 0 0 1 3 0 0"/></components></object>
    <object id="2" pid="9"><mesh><vertices>
      <vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/>
    </vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object>`));
  expect(ignored).toBe(true);
  expect(shapes[0]?.indices).toEqual(Uint32Array.of(2,1,0));
  expect(shapes[0]?.positions).toEqual(Float32Array.of(101.6,76.2,50.8, 101.6,50.8,50.8, 76.2,76.2,50.8));
});

test('rejects cycles, missing objects and out-of-range triangle indices', () => {
  expect(() => read3mf(file('<object id="1"><components><component objectid="1"/></components></object>'))).toThrow(/nested/);
  expect(() => read3mf(file(''))).toThrow(/missing/);
  expect(() => read3mf(file('<object id="1"><mesh><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object>'))).toThrow(/triangle/);
});
