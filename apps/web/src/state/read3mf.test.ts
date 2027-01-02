import { strToU8, zipSync } from 'fflate';
import { describe, expect, test } from 'vitest';
import { createProject, meshSize, packed, triangles } from '@charm-studio/document';
import { addMeshNodes } from './meshNodes';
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
  // Measured from the place of the object, so the numbers stay short.
  const { origin, positions } = shapes[0]!;
  expect(Array.from(positions, (v, i) => Math.round((v + origin![i % 3]!) * 1e4) / 1e4)).toEqual([101.6,76.2,50.8, 101.6,50.8,50.8, 76.2,76.2,50.8]);
});

test('rejects cycles, missing objects and out-of-range triangle indices', () => {
  expect(() => read3mf(file('<object id="1"><components><component objectid="1"/></components></object>'))).toThrow(/nested/);
  expect(() => read3mf(file(''))).toThrow(/missing/);
  expect(() => read3mf(file('<object id="1"><mesh><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object>'))).toThrow(/triangle/);
});

test('3MF object base material and triangle color group with three corners', () => {
  const { shapes, ignored } = read3mf(file(`
    <basematerials id="4"><base displaycolor="#AABBCCFF"/></basematerials>
    <m:colorgroup id="3"><m:color color="#FF0000"/><m:color color="#0000FF"/></m:colorgroup>
    <object id="1" pid="4" pindex="0"><mesh>
    <vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/>
    <triangle v1="0" v2="1" v3="2"/><triangle v1="0" v2="2" v3="1" pid="3" p1="0" p2="1" p3="1"/>
    </mesh></object>`));
  expect(ignored).toBe(false);
  expect(shapes[0]!.rgb).toEqual(Uint8Array.of(170,187,204,85,0,170));
});

test('Bambu whole triangle paint follows reversed triangle order on reflection', () => {
  const colours = Array(16).fill('#000000');
  colours[1] = '#112233';
  colours[15] = '#CCDDFF';
  const data = zipSync({
    'Metadata/project_settings.config':strToU8(JSON.stringify({filament_colour:colours})),
    'Metadata/model_settings.config':strToU8('<object id="1"><metadata key="extruder" value="2"/></object>'),
    '3D/3dmodel.model':strToU8(`<model><resources><object id="1"><mesh>
      <vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/>
      <triangle v1="0" v2="1" v3="2" paint_color="8"/><triangle v1="0" v2="2" v3="1" paint_color="DC"/><triangle v1="0" v2="1" v3="2"/>
      </mesh></object></resources><build><item objectid="1" transform="-1 0 0 0 1 0 0 0 1 0 0 0"/></build></model>`),
  });
  expect(read3mf(data).shapes[0]!.rgb).toEqual(Uint8Array.of(17,34,51,204,221,255,17,34,51));
});

const bambu = (extruders: Record<string, number>, objects: string, items: string) => zipSync({
  'Metadata/project_settings.config': strToU8(JSON.stringify({ filament_colour: ['#FFFFFF', '#FF0000'] })),
  'Metadata/model_settings.config': strToU8(Object.entries(extruders).map(([id, e]) => `<object id="${id}"><metadata key="extruder" value="${e}"/></object>`).join('')),
  '3D/3dmodel.model': strToU8(`<model><resources>${objects}</resources><build>${items}</build></model>`),
});
const tri = (id: number) => `<object id="${id}"><mesh><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/><triangle v1="0" v2="1" v3="2"/></mesh></object>`;

test('a Bambu file in one filament with nothing painted opens without colors, as before', () => {
  const { shapes } = read3mf(bambu({ 1: 1, 2: 1 }, tri(1) + tri(2), '<item objectid="1"/><item objectid="2"/>'));
  expect(shapes.map((s) => s.rgb)).toEqual([undefined, undefined]);
});

test('a Bambu file with parts in two filaments keeps each part\'s filament color', () => {
  const { shapes } = read3mf(bambu({ 1: 1, 2: 2 }, tri(1) + tri(2), '<item objectid="1"/><item objectid="2"/>'));
  expect(shapes.map((s) => [...s.rgb!])).toEqual([[255, 255, 255], [255, 0, 0]]);
});

describe('files from elsewhere (brief 73)', () => {
  const MESH = '<mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh>';
  const model = (objects: string, items: string): string => `<model><resources>${objects}</resources><build>${items}</build></model>`;
  const pack = (files: Record<string, string>) => read3mf(zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)]))));
  test('an object without a shape is left out and named', () => {
    const { shapes, leftOut } = pack({ '3D/3dmodel.model': model(`<object id="1" name="Body">${MESH}</object><object id="2" name="Arm"><mesh/></object>`, '<item objectid="1"/><item objectid="2"/>') });
    expect([shapes.map((s) => s.name), leftOut]).toEqual([['Body'], ['1 part of this file has no shape in it and is left out: Arm.']]);
    expect(pack({ '3D/3dmodel.model': model(`<object id="1">${MESH}</object>`, '<item objectid="1"/><item objectid="1"/>') }).leftOut).toEqual([]);
    expect(() => pack({ '3D/3dmodel.model': model('<object id="2" name="Arm"><mesh/></object>', '<item objectid="2"/>') })).toThrow('There is no 3D shape in this file.');
  });
  test('a part of the file that stops too early, and shapes of a kind that cannot be read', () => {
    const main = model('<object id="1"><components><component objectid="5" p:path="/3D/a.model"/></components></object>', '<item objectid="1"/>');
    expect(pack({ '3D/3dmodel.model': main, '3D/a.model': `<model><resources><object id="5">${MESH}` }).leftOut).toEqual(['This file stops too early, so some of its shape may be missing.']);
    expect(pack({ '3D/3dmodel.model': model(`<object id="1">${MESH.replace('</mesh>', '<b:beamlattice radius="1"><b:beams/></b:beamlattice></mesh>')}</object>`, '<item objectid="1"/>') }).leftOut).toEqual(['Thin bars (a beam lattice) in this file cannot be read and are left out.']);
  });
  test('names with accents, emoji and signs, and a part in a file with such a name', () => {
    expect(pack({ '3D/3dmodel.model': model(`<object id="1" name="Caf&#233;/&#x1F600; &lt;Tom &amp; &quot;Jo&quot;&gt; &amp;lt;">${MESH}</object>`, '<item objectid="1"/>') }).shapes[0]!.name).toBe('Café/😀 <Tom & "Jo"> &lt;');
    for (const [inZip, said] of [['3D/Café #1.model', '/3D/Café #1.model'], ['3D/Caf%C3%A9 %231.model', '/3D/Caf%C3%A9%20%231.model'], ['3D/Tom & Jo.model', '/3D/Tom &amp; Jo.model'], ['3D/100%.model', '100%.model']] as const) {
      const main = model(`<object id="1"><components><component objectid="5" p:path="${said}"/></components></object>`, '<item objectid="1"/>');
      expect(pack({ '3D/3dmodel.model': main, [inZip]: model(`<object id="5" name="Ear">${MESH}</object>`, '') }).shapes.map((s) => s.name), inZip).toEqual(['Ear']);
    }
  });
});

describe('which model, and where its points are', () => {
  const one = (size: number, unit = 'millimeter') => strToU8(`<model unit="${unit}"><resources><object id="1"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="${size}" y="0" z="0"/><vertex x="0" y="${size}" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources><build><item objectid="1"/></build></model>`);
  const rels = (target: string, more = '') => strToU8(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r0" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail" Target="/Metadata/plate.png"/><Relationship Id="r1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="${target}"${more}/></Relationships>`);
  const wide = (files: Record<string, Uint8Array>) => Math.max(...read3mf(zipSync(files)).shapes[0]!.positions);
  test('the model that the package names is opened, not the one with the usual name', () => {
    for (const target of ['/3D/real.model', '3D/real.model', '/3D/REAL.model']) expect(wide({ '_rels/.rels': rels(target), '3D/3dmodel.model': one(10), '3D/real.model': one(25) }), target).toBe(25);
    // Whatever the order in the package, and also one with another ending or a name of its own.
    expect(wide({ '3D/real.model': one(25), '3D/3dmodel.model': one(10), '_rels/.rels': rels('/3D/real.model') })).toBe(25);
    expect(wide({ '_rels/.rels': rels('/Teile/K%C3%B6nig.xml'), 'Teile/König.xml': one(25) })).toBe(25);
  });
  test('the usual name counts where the package names none that is there', () => {
    for (const r of [rels('/3D/lost.model'), rels('https://example.com/3D/real.model', ' TargetMode="External"'), strToU8('no list')]) expect(wide({ '_rels/.rels': r, '3D/3dmodel.model': one(10), '3D/real.model': one(25) })).toBe(10);
    expect(wide({ '3D/3dmodel.model': one(10) })).toBe(10);
  });
  test('a point that is no number is refused, and never opened as a shape', () => {
    const points = (x: string, unit = 'millimeter', place = '', quote = '"') => zipSync({ '3D/3dmodel.model': strToU8(`<model unit="${unit}"><resources><object id="1"><mesh><vertices><vertex x=${quote}${x}${quote} y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources><build><item objectid="1"${place}/></build></model>`) });
    for (const file of [points('bad'), points('1e39'), points('-1e39'), points(''), points(' '), points('NaN', 'inch', '', "'"), points('1e36', 'meter'), points('1e30', 'millimeter', ' transform="1e30 0 0 0 1 0 0 0 1 0 0 0"'), points('0', 'millimeter', ' transform="1 0 0 0 1 0 0 0 1 1e39 0 0"')]) expect(() => read3mf(file)).toThrow(/is not a number, or is far too large/);
    expect(read3mf(points('1.5e1')).shapes[0]!.positions[0]).toBe(15);
  });
});

test('drops points outside the triangles before passing a 3MF on', () => {
  const { shapes } = read3mf(file(`<object id="1"><mesh>
    <vertex x="0" y="0" z="0"/><vertex x="0" y="0" z="80"/>
    <vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/>
    <triangle v1="0" v2="2" v3="3"/></mesh></object>`));
  expect(shapes[0]!.positions.length).toBe(9);
  expect([...shapes[0]!.indices]).toEqual([0, 1, 2]);
});

test.each(['0', 'false'])('leaves a copy marked printable=%s out of printing without settings', (flag) => {
  const { shapes, leftOut } = read3mf(zipSync({ '3D/3dmodel.model': strToU8(`<model><resources>
    <object id="1"><mesh><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/>
    <vertex x="0" y="1" z="0"/><triangle v1="0" v2="1" v3="2"/></mesh></object>
    </resources><build><item objectid="1"/><item objectid="1" printable="${flag}"
    transform="1 0 0 0 1 0 0 0 1 35 0 0"/></build></model>`) }));
  const made = addMeshNodes(createProject('Test'), shapes, shapes, '', 1, new Map());
  expect(made.map(({ node }) => node.visible)).toEqual([true, false]);
  expect(leftOut.join(' ')).toContain('1 copy');
});

test('a saved design measures the surface without moving or rescaling its points', () => {
  const positions = Float32Array.of(0,0,0, 10,0,0, 0,10,25, 0,0,100);
  const node = { positions: packed(positions), indices: packed(Uint32Array.of(0,1,2)) };
  expect(meshSize(node)).toEqual([10, 10, 25]);
  expect(triangles(node).positions).toEqual(positions);
});
