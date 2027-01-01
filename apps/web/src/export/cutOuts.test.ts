import { strToU8, zipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadEngine, type Engine } from '@charm-studio/mesh';
import { isHelper, read3mf, type Shape } from '../state/read3mf';
import { cutsIn, withCuts } from './cutOuts';
import { partsOfShapes, sizeOf } from './sheetParts';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

const FACES = [[0, 3, 2], [0, 2, 1], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]] as const;
type P = [number, number, number];
/** A box from corner to corner. `open`: one triangle is missing. `paint`: an attribute for the triangles of its top. */
const box = (id: number, [x, y, z]: P, [X, Y, Z]: P, paint = '', open = false): string => `<object id="${id}" type="model"><mesh><vertices>${[[x, y, z], [X, y, z], [X, Y, z], [x, Y, z], [x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]].map(([a, b, c]) => `<vertex x="${a}" y="${b}" z="${c}"/>`).join('')}</vertices><triangles>${FACES.slice(open ? 1 : 0).map(([a, b, c], i) => `<triangle v1="${a}" v2="${b}" v3="${c}"${i === 2 || i === 3 ? paint : ''}/>`).join('')}</triangles></mesh></object>`;
/** A block of 20 x 20 x 10 mm with the shapes of `holes` in its object, as a slicer saves it. A second object without any stands beside it. */
function file(holes: string[], { paint = '', open = false, turn = '1 0 0 0 1 0 0 0 1' } = {}): Shape[] {
  const ids = holes.map((_, i) => 2 + i);
  return read3mf(zipSync({
    'Metadata/project_settings.config': strToU8(JSON.stringify({ filament_colour: ['#FFFFFF', '#FF0000'] })),
    'Metadata/model_settings.config': strToU8(`<config><object id="8"><metadata key="name" value="block"/><metadata key="extruder" value="1"/><part id="1" subtype="normal_part"><metadata key="name" value="block"/></part>${ids.map((id) => `<part id="${id}" subtype="negative_part"><metadata key="name" value="hole"/></part>`).join('')}</object><object id="9"><metadata key="extruder" value="2"/></object></config>`),
    '3D/3dmodel.model': strToU8(`<model unit="millimeter"><resources>${box(1, [0, 0, 0], [20, 20, 10], paint, open)}${holes.join('')}<object id="8" type="model"><components>${[1, ...ids].map((id) => `<component objectid="${id}"/>`).join('')}</components></object>${box(9, [0, 0, 0], [5, 5, 5])}</resources><build><item objectid="8" transform="${turn} 50 50 0"/><item objectid="9" transform="1 0 0 0 1 0 0 0 1 100 50 0"/></build></model>`),
  })).shapes;
}
const volume = ({ positions: p, indices: x }: { positions: ArrayLike<number>; indices: ArrayLike<number> }): number => {
  let six = 0;
  for (let t = 0; t < x.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((d) => p[3 * x[t + k]! + d]!)) as [P, P, P];
    six += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  return Math.abs(six / 6);
};
const printed = (shapes: readonly Shape[]): Shape[] => shapes.filter((s) => !isHelper(s));

describe('holes that a slicer would cut', () => {
  it('cuts both closed holes and names the open helper once', () => {
    const shapes = file([box(2, [3, 3, -1], [8, 8, 4]), box(3, [9, 9, 0], [11, 11, 5], '', true), box(4, [12, 12, -1], [16, 16, 11])]);
    const bad = shapes.filter(isHelper)[1]!;
    const r = withCuts(engine, shapes.map((s) => s === bad ? { ...s, name: 'Open box' } : s));
    expect(volume(printed(r.shapes)[0]!)).toBeCloseTo(3740, 2);
    expect(r.open).toEqual(['Open box']);
  });
  it('are cut out of the part of their object, and of no other', () => {
    // One goes 4 mm into the block from below, one goes through it.
    const shapes = file([box(2, [3, 3, -1], [8, 8, 4]), box(3, [12, 12, -1], [16, 16, 11])]);
    expect(cutsIn(shapes)).toBe(true);
    const r = withCuts(engine, shapes), [block, other] = partsOfShapes(r.shapes, 1, true);
    expect(r.open).toEqual([]);
    expect(volume(block!.part)).toBeCloseTo(4000 - 100 - 160, 2);
    expect(sizeOf(block!.part.positions)).toEqual([20, 20, 10]);
    expect(volume(other!.part)).toBeCloseTo(125, 3);
  });
  it('are cut in an object that the file mirrors', () => {
    const [block] = printed(withCuts(engine, file([box(2, [3, 3, -1], [8, 8, 4])], { turn: '-1 0 0 0 1 0 0 0 1' })).shapes);
    expect(volume(block!)).toBeCloseTo(3900, 2);
  });
  it('leave the color of the part where it was, and their walls get the one that most of it has', () => {
    // The top is red, the rest white, and the hole goes through the top.
    const [block] = printed(withCuts(engine, file([box(2, [3, 3, 5], [8, 8, 11])], { paint: ' paint_color="8"' })).shapes), { positions: p, indices: x, rgb } = block!;
    const top = (t: number) => [0, 1, 2].every((k) => p[3 * x[3 * t + k]! + 2] === 10);
    expect(rgb).toHaveLength(x.length);
    for (let t = 0; t < x.length / 3; t++) expect([...rgb!.slice(3 * t, 3 * t + 3)]).toEqual(top(t) ? [255, 0, 0] : [255, 255, 255]);
  });
  it('keep painted support on what is left', () => {
    const [block] = printed(withCuts(engine, file([box(2, [3, 3, 5], [8, 8, 11])], { paint: ' paint_supports="4"' })).shapes), { positions: p, indices: x, from } = block!;
    const top = Array.from({ length: x.length / 3 }, (_, t) => t).filter((t) => [0, 1, 2].every((k) => p[3 * x[3 * t + k]! + 2] === 10));
    expect([...from!.marks!.support!.keys()].sort((a, b) => a - b)).toEqual(top);
  });
  it('change nothing where they do not meet the part, or where there are none', () => {
    const beside = file([box(2, [30, 30, 0], [35, 35, 5])]);
    expect(withCuts(engine, beside)).toEqual({ open: [], shapes: beside });
    expect(cutsIn(file([]))).toBe(false);
  });
  it('are named when the part is not closed, which stays whole then', () => {
    const shapes = file([box(2, [3, 3, 5], [8, 8, 11])], { open: true }), r = withCuts(engine, shapes);
    expect(r.open).toEqual(['block']);
    expect(r.shapes).toEqual(shapes);
  });
});
