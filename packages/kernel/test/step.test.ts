/** Exact solids opened from STEP files (W-26b). The files are written here: by our own export, by OpenCascade, or as edited text. */
import { beforeAll, describe, expect, it } from 'vitest';
import { exportSTEP, getOC, makeBox, makeCylinder, makeEllipsoid, makeSphere, type Shape3D } from 'replicad';
import { commands, createProject, defaultFeature, DocumentStore, parseProject, serializeProject, type ImportedNode } from '@charm-studio/document';
import { Evaluator } from '../src/occt/evaluator';
import { boxOf, tightBox } from '../src/occt/bounds';
import { readStep } from '../src/occt/step';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

const bytesOf = (text: string) => new TextEncoder().encode(text);
async function stepOf(shapes: { shape: unknown; name: string }[], unit = 'MM'): Promise<string> {
  return exportSTEP(shapes as { shape: Shape3D; name: string }[], { unit, modelUnit: 'MM' } as never).text();
}

/** An assembly: "Bolt" placed twice around "Block", written in an order that is not the order of the products. */
function assembly(): string {
  const oc = getOC();
  const str = (s: string) => new oc.TCollection_ExtendedString(s, true);
  const doc = new oc.TDocStd_Document(str('XmlOcaf'));
  oc.XCAFDoc_ShapeTool.SetAutoNaming(false);
  const tool = oc.XCAFDoc_DocumentTool.ShapeTool(doc.Main());
  const product = (shape: Shape3D, name: string) => {
    const label = tool.AddShape(shape.wrapped, false, false);
    oc.TDataStd_Name.Set(label, str(name));
    return label;
  };
  const block = product(makeBox([0, 0, 0], [20, 10, 5]), 'Block'), bolt = product(makeCylinder(3, 10), 'Bolt');
  const top = tool.NewShape();
  oc.TDataStd_Name.Set(top, str('Everything'));
  for (const [label, x] of [[bolt, 5], [bolt, 15], [block, 0]] as const) {
    const move = new oc.gp_Trsf();
    move.SetTranslation(new oc.gp_Vec(x, 0, 5));
    tool.AddComponent(top, label, new oc.TopLoc_Location(move));
  }
  tool.UpdateAssemblies();
  oc.Interface_Static.SetCVal('write.step.unit', 'MM');
  const writer = new oc.STEPCAFControl_Writer();
  writer.SetNameMode(true);
  expect(writer.Perform(doc, 'assembly.step', new oc.Message_ProgressRange())).toBeTruthy();
  const text = new TextDecoder().decode(oc.FS.readFile('/assembly.step') as Uint8Array);
  oc.FS.unlink('/assembly.step');
  return text;
}

let gen = 0;
const evaluate = async (ev: Evaluator, s: DocumentStore) =>
  new Map((await ev.evaluate({ generation: ++gen, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'quality', knownMeshKeys: [] })).results.map((r) => [r.id, r]));
async function opened(text: string, name = 'part.step') {
  const s = new DocumentStore(createProject()), file = await readStep(bytesOf(text), name);
  return { s, file, ids: commands.addImported(s, file.parts), ev: new Evaluator() };
}

describe('reading a STEP file', () => {
  it('makes a part of every solid, with its name, size and place', async () => {
    const { s, file, ids, ev } = await opened(await stepOf([
      { shape: makeBox([30, 0, 2], [50, 10, 7]), name: 'Büchse Đế' },
      { shape: makeCylinder(10, 20), name: "Rod 'A'" },
    ]));
    expect(file).toMatchObject({ unit: 'millimetres', loose: 0, faulty: 0, faces: 9 });
    expect(file.parts.map((p) => p.name)).toEqual(['Büchse Đế', "Rod 'A'"]);
    file.sizeMm.forEach((v, k) => expect(v).toBeCloseTo([60, 20, 20][k]!, 6));
    const r = await evaluate(ev, s);
    // Together in the middle of the plate; the distance between the parts is that of the file.
    expect(r.get(ids[0]!)!.bounds).toEqual({ min: [10, 0, 2], max: [30, 10, 7] });
    expect(r.get(ids[1]!)!.bounds).toEqual({ min: [-30, -10, 0], max: [-10, 10, 20] });
    expect(r.get(ids[0]!)!.localBounds).toEqual({ min: [-10, -5, 0], max: [10, 5, 5] });
    expect(r.get(ids[0]!)!.volume).toBeCloseTo(1000, 8);
    expect(r.get(ids[1]!)!.volume).toBeCloseTo(Math.PI * 2000, 6);
    // Faces of an exact solid, not triangles of a mesh.
    expect(r.get(ids[1]!)!.mesh!.faceGroups.length / 3).toBe(3);
  });

  it('names the parts of an assembly by the solid they are, also where one is used twice', async () => {
    const { s, ids, ev } = await opened(assembly());
    const r = await evaluate(ev, s);
    const seen = ids.map((id) => [s.project.nodes[id]!.name, Math.round(r.get(id)!.volume!)]);
    expect(seen).toHaveLength(3);
    expect(seen.find(([n]) => n === 'Block')![1]).toBe(1000);
    expect(seen.filter(([n]) => String(n).startsWith('Bolt')).map((x) => x[1])).toEqual([283, 283]);
    expect(new Set(seen.map(([n]) => n))).toEqual(new Set(['Block', 'Bolt', 'Bolt 2']));
  });

  it('numbers the parts when the file has no names', async () => {
    const text = (await stepOf([{ shape: makeBox([0, 0, 0], [1, 1, 1]), name: 'AAA' }, { shape: makeBox([2, 0, 0], [3, 1, 1]), name: 'BBB' }])).replace(/'(AAA|BBB)'/g, "''");
    expect((await readStep(bytesOf(text), 'my hook.stp')).parts.map((p) => p.name)).toEqual(['my hook part 1', 'my hook part 2']);
  });

  it('takes the units from the file', async () => {
    const mm = await stepOf([{ shape: makeBox([0, 0, 0], [2, 3, 4]), name: 'B' }]);
    const size = async (text: string) => {
      const { unit, sizeMm } = await readStep(bytesOf(text), 'b.step');
      return [unit, ...sizeMm.map((v) => +v.toFixed(6))];
    };
    expect(await size(mm)).toEqual(['millimetres', 2, 3, 4]);
    expect(await size(mm.replace('SI_UNIT(.MILLI.,.METRE.)', 'SI_UNIT(.CENTI.,.METRE.)'))).toEqual(['centimetres', 20, 30, 40]);
    // Written in inches by OpenCascade: other numbers in the file, the same part.
    const inch = await stepOf([{ shape: makeBox([0, 0, 0], [2, 3, 4]), name: 'B' }], 'INCH');
    expect(inch).toContain("CONVERSION_BASED_UNIT('INCH'");
    expect(await size(inch)).toEqual(['inches', 2, 3, 4]);
  });

  it('says what is wrong with a file it cannot open', async () => {
    const good = await stepOf([{ shape: makeBox([0, 0, 0], [1, 1, 1]), name: 'B' }]);
    const read = (text: string) => readStep(bytesOf(text), 'x.step');
    await expect(read('')).rejects.toThrow('This file is empty.');
    await expect(read('solid not a step file')).rejects.toThrow('not a STEP file');
    // Comments before the first word are allowed, and many of them do not hold it up.
    await expect(read('/**/'.repeat(200) + 'x')).rejects.toThrow('not a STEP file');
    expect((await read('/* made by hand */\n/* twice */\n' + good)).parts).toHaveLength(1);
    await expect(read(good.slice(0, good.length * 0.6))).rejects.toThrow('damaged or not complete');
    await expect(read(good.replace(/DATA;[\s\S]*ENDSEC;/, 'DATA;\nENDSEC;'))).rejects.toThrow('There is no 3D shape');
    await expect(read(await stepOf([{ shape: makeBox([0, 0, 0], [9, 9, 9]).faces[0], name: 'S' }]))).rejects.toThrow('only surfaces, not a solid');
    await expect(readStep({ length: 101e6 } as Uint8Array, 'x.step')).rejects.toThrow('101 MB');
    // The reader still works after all of these.
    expect((await read(good)).parts).toHaveLength(1);
  });

  it('counts the loose surfaces beside a solid and leaves them out', async () => {
    const file = await readStep(bytesOf(await stepOf([{ shape: makeBox([0, 0, 0], [9, 9, 9]).faces[0], name: 'S' }, { shape: makeBox([0, 0, 0], [1, 1, 1]), name: 'B' }])), 'x.step');
    expect(file).toMatchObject({ loose: 1, parts: [{ name: 'B' }] });
  });
});

describe('an opened part is edited like our own', () => {
  const block = async () => opened(await stepOf([{ shape: makeBox([0, 0, 0], [20, 20, 10]), name: 'Block' }]));

  it('is made bigger exactly, and keeps its proportions', async () => {
    const { s, ids: [id], ev } = await block();
    commands.resize(s, id!, [1.5, 1.5, 1.5]);
    const r = (await evaluate(ev, s)).get(id!)!;
    expect(r.localBounds).toEqual({ min: [-15, -15, 0], max: [15, 15, 15] });
    expect(r.volume).toBeCloseTo(4000 * 1.5 ** 3, 6);
    expect(r.info).toMatchObject({ widthMm: 30, depthMm: 30, heightMm: 15 });
    expect(() => commands.resize(s, id!, [2, 1, 1])).toThrow(/proportions/);
  });

  it('is turned, mirrored, cut by a hole and joined with a shape of ours', async () => {
    const { s, ids: [id], ev } = await block();
    commands.setTransform(s, id!, { rotation: [0, 0, 90], mirror: [true, false, false] });
    const hole = commands.addPrimitive(s, 'cylinder', { params: { width: 8, depth: 8, height: 30 }, offset: [0, 0, -5] });
    commands.setRole(s, [hole], 'hole');
    const post = commands.addPrimitive(s, 'box', { params: { width: 4, depth: 4, height: 15 }, offset: [7, 7, 0] });
    const g = commands.group(s, [id!, hole, post]);
    const r = (await evaluate(ev, s)).get(g)!;
    expect(r.error).toBeUndefined();
    expect(r.volume).toBeCloseTo(4000 - Math.PI * 16 * 10 + 16 * 5, 5);
  });

  it('gets rounded and bevelled edges and a hollow', async () => {
    const { s, ids: [id], ev } = await block();
    const before = (await evaluate(ev, s)).get(id!)!.volume!;
    commands.addFeature(s, id!, { ...defaultFeature('fillet'), radiusMm: 2, edges: 'vertical' } as never);
    const rounded = (await evaluate(ev, s)).get(id!)!;
    expect(rounded.error).toBeUndefined();
    expect(before - rounded.volume!).toBeCloseTo(4 * (4 - Math.PI) * 10, 5);
    commands.addFeature(s, id!, { ...defaultFeature('chamfer'), distanceMm: 1, edges: 'top' } as never);
    const bevelled = (await evaluate(ev, s)).get(id!)!;
    expect(bevelled.error).toBeUndefined();
    expect(bevelled.volume!).toBeLessThan(rounded.volume!);
  });

  it('goes out as STEP and STL, and comes back from STEP with the same volume', async () => {
    const { s, ids, ev } = await opened(assembly());
    const total = async (store: DocumentStore) => [...(await evaluate(ev, store)).values()].reduce((v, r) => v + r.volume!, 0);
    const out = await ev.exportStep({ nodes: s.project.nodes, rootIds: s.project.rootIds });
    const again = new DocumentStore(createProject());
    const file = await readStep(out, 'again.step');
    commands.addImported(again, file.parts);
    expect(file.parts.map((p) => p.name).sort()).toEqual(['Block', 'Bolt', 'Bolt 2']);
    const v = await total(s);
    expect(v).toBeCloseTo(1000 + 2 * Math.PI * 90, 6);
    expect(Math.abs((await total(again)) - v)).toBeLessThan(1e-6);
    expect((await ev.exportStl({ nodes: s.project.nodes, rootIds: s.project.rootIds })).objects).toBe(ids.length);
  });

  it('is in the saved project, so the file is not needed again', async () => {
    const { s, ids: [id], ev } = await block();
    commands.resize(s, id!, [2, 2, 2]);
    const text = serializeProject(s.project);
    const back = new DocumentStore(parseProject(text));
    expect(back.project.nodes[id!]).toEqual(s.project.nodes[id!]);
    const [a, b] = [(await evaluate(ev, s)).get(id!)!, (await evaluate(new Evaluator(), back)).get(id!)!];
    expect(b.volume).toBe(a.volume);
    expect(b.localBounds).toEqual(a.localBounds);
  });

  it('says so on the part when the stored shape is damaged', async () => {
    const { s, ids: [id], ev } = await block();
    const n = s.project.nodes[id!] as ImportedNode;
    const bad = new DocumentStore({ ...s.project, nodes: { [id!]: { ...n, shape: 'AAAA' + n.shape.slice(4) } } });
    expect((await evaluate(ev, bad)).get(id!)!.error).toMatch(/damaged/);
  });
});

it('the quick exact bounds are those of OpenCascade', () => {
  const plate = (makeBox([-20, -10, 0], [20, 10, 6]).cut(makeCylinder(3, 20, [5, 0, -5])) as Shape3D).fillet(1.5);
  for (const shape of [plate, plate.clone().rotate(33, [0, 0, 0], [1, 2, 3]), makeSphere(7).rotate(20, [0, 0, 0], [1, 1, 0]), makeCylinder(4, 9).rotate(40, [0, 0, 0], [1, 1, 0]), makeEllipsoid(9, 5, 3).rotate(35, [0, 0, 0], [1, 2, 0])] as Shape3D[]) {
    const slow = boxOf(shape.wrapped, true)!, { min, max } = tightBox(shape.wrapped);
    [...min, ...max].forEach((v, k) => expect(Math.abs(v - slow[k]!)).toBeLessThan(5e-7));
  }
});
