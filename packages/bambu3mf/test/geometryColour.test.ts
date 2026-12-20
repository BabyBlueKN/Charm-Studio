/** Owner, 2026-12-20: the filament picked for a part is its colour in a Shapes only file; none picked, no colour. */
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { commands, createProject, DocumentStore, type FilamentSlot } from '@charm-studio/document';
import { geometryPackage, shapesFile, type PartMesh } from '../src';

const box: PartMesh = { positions: [0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0, 0, 0, 5, 10, 0, 5, 10, 10, 5, 0, 10, 5], indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] };
const matte = (colourName: string, hex: string): Omit<FilamentSlot, 'id'> => ({ vendor: 'Bambu Lab', name: 'Bambu PLA Matte', type: 'PLA', productId: 'GFA01', colourName, colourCode: null, hex, custom: null, extruder: 'auto' } as Omit<FilamentSlot, 'id'>);
const model = (bytes: Uint8Array) => strFromU8(unzipSync(bytes)['3D/3dmodel.model']!);

describe('picked filament colours in Shapes only files', () => {
  it('writes no colour when no filament is picked', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box');
    const xml = model(shapesFile(s.project, [[a, box]]));
    expect(xml).not.toContain('basematerials');
    expect(xml).not.toContain('pid=');
  });

  it('gives each part its picked colour, and parts without one the first filament, as on screen', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box'), b = commands.addPrimitive(s, 'box'), c = commands.addPrimitive(s, 'box');
    commands.printWith(s, [a], matte('Plum', '#950051'));
    commands.printWith(s, [b], matte('Sky Blue', '#56b7e6'));
    const xml = model(shapesFile(s.project, [[a, box], [b, box], [c, box]]));
    expect(xml).toContain('<basematerials id="4"><base name="Bambu PLA Matte Plum" displaycolor="#950051FF"/><base name="Bambu PLA Matte Sky Blue" displaycolor="#56B7E6FF"/></basematerials>');
    // The materials come before the objects that use them.
    expect(xml.indexOf('<basematerials')).toBeLessThan(xml.indexOf('<object'));
    expect([...xml.matchAll(/<object id="(\d)"[^>]*?(?: pid="4" pindex="(\d)")?>/g)].map((m) => [m[1], m[2]])).toEqual([['1', '0'], ['2', '1'], ['3', '0']]);
  });

  it('names the colours in the package notes', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box');
    commands.printWith(s, [a], matte('Plum', '#950051'));
    const zip = unzipSync(geometryPackage(s.project, [[a, box]]));
    expect(model(zip['Other-GeometryOnly.3mf']!)).toContain('displaycolor="#950051FF"');
    expect(JSON.parse(strFromU8(zip['Targets.json']!)).colours).toContain('Bambu PLA Matte Plum #950051');
  });
});
