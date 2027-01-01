/** A second gear beside one that is turned, mirrored or in a group: where it is seen, the two run together. */
import { beforeEach, expect, it, vi } from 'vitest';
import { mat4, type Vec3 } from '@charm-studio/core';
import { boltOf, commands, createProject, gearFor, gearOf, hubFor, isMirrored, pairPlace, transformToMatrix, worldMatrix, type GearPart, type MechanicalNode, type Transform } from '@charm-studio/document';
vi.mock('../printing/printing', async () => {
  const { plateGeometry } = await import('@charm-studio/catalog');
  return { usePrinting: { getState: () => ({ catalog: null }) }, geometryFor: () => plateGeometry(null, { width: 256, depth: 256, height: 256 }, 0.2) };
});
vi.mock('../state/app', async () => { const d = await import('@charm-studio/document'); return { docStore: new d.DocumentStore(d.createProject()), toast: vi.fn() }; });
vi.mock('../state/actions', () => ({ freePlace: async () => [0, 0, 0], setSelection: () => undefined }));
import { useWorkspace } from '../state/workspace';
import { docStore, toast } from '../state/app';
import { addApart, addBeside, changePart, hardwareInput } from './parts';

beforeEach(() => docStore.load(createProject()));
const at = (x: number): Transform => ({ position: [x, 0, 0], rotation: [0, 0, 0], mirror: [false, false, false] });
const seen = (id: string, p: Vec3): Vec3 => mat4.transformPoint(worldMatrix(docStore.project, id), p);
const added = async (go: () => unknown): Promise<string> => { const before = new Set(Object.keys(docStore.project.nodes)); expect(await go()).toBeFalsy(); return Object.keys(docStore.project.nodes).find((k) => !before.has(k))!; };

const CASES: [string, boolean, GearPart][] = [['on its own', false, gearOf('wheel')], ['in a group', true, gearOf('wheel')], ['in a group, with slanted teeth', true, gearOf('wheel', { slant: 'slanted' })], ['in a group, a bar', true, gearOf('rack')]];
it.each(CASES)('a gear %s', async (_, grouped, a) => {
  const id = commands.addMechanical(docStore, { part: a, transform: { ...at(0), rotation: [0, 0, 20] } }), other = commands.addMechanical(docStore, { part: boltOf('M8', 'hex'), transform: at(60) }), b = gearFor(a, 'wheel', 30), whole = grouped ? commands.group(docStore, [id, other]) : id;
  const place = pairPlace(a, b);
  if (typeof place === 'string') throw new Error(place);
  const inPair = transformToMatrix({ position: [place.x, place.y, 0], rotation: [0, 0, place.turnDeg], mirror: [false, false, false] });
  for (const mirrored of [false, true]) {
    const t = docStore.project.nodes[whole]!.transform;
    commands.setTransform(docStore, whole, { position: [t.position[0] + 100, t.position[1] + 40, t.position[2]], rotation: [10, 0, 30], mirror: [mirrored, false, false] });
    const n = docStore.project.nodes[id] as MechanicalNode, made = await added(() => addBeside(n, b));
    // Every point of the second lies where the pair has it, as seen through all that turns and mirrors the first.
    for (const p of [[0, 0, 0], [7, 0, 0], [0, 7, 0], [0, 0, 7]] as Vec3[]) seen(made, p).forEach((v, d) => expect(v).toBeCloseTo(seen(id, mat4.transformPoint(inPair, p))[d]!, 6));
    expect(isMirrored(docStore.project.nodes, made)).toBe(mirrored);
    const apart = await added(() => addApart(n, b));
    expect(isMirrored(docStore.project.nodes, apart)).toBe(mirrored && a.slant !== 'straight');
  }
});

it('places both corrected collars at the working distance', async () => {
  const part = gearOf('wheel', { teeth: 20, moduleMm: 2, hubMm: 42, hubHighMm: 7 });
  const id = commands.addMechanical(docStore, { part, transform: at(0) });
  const other = await added(() => addBeside(docStore.project.nodes[id] as MechanicalNode, part));
  expect(seen(other, [0, 0, 0])[0]).toBeCloseTo(40);
  for (const key of [id, other]) expect((docStore.project.nodes[key] as MechanicalNode).part).toMatchObject({ hubMm: 39.9 });
  // One Undo takes the second gear away and gives the first its own collar back.
  docStore.undo();
  expect(docStore.project.nodes[other]).toBeUndefined();
  expect((docStore.project.nodes[id] as MechanicalNode).part).toMatchObject({ hubMm: 42 });
});

it('stores the safe key depth on edit and keeps the old bolt on undo', () => {
  const part = boltOf('M8', 'flat', { lengthMm: 10 });
  const id = commands.addMechanical(docStore, { part, transform: at(0) });
  expect(changePart(docStore.project.nodes[id] as MechanicalNode, { ...part, keyMm: 10, keyDeepMm: 6 })).toBeNull();
  expect((docStore.project.nodes[id] as MechanicalNode).part).toMatchObject({ keyMm: 10, keyDeepMm: 2.786 });
  docStore.undo();
  expect((docStore.project.nodes[id] as MechanicalNode).part).toEqual(part);
});

it('refuses a narrow M10 head and a short flat bolt without changing the part', () => {
  for (const [part, patch, message] of [
    [boltOf('M10', 'button', { lengthMm: 16 }), { headMm: 9 }, 'The head must be wider than the bolt.'],
    [boltOf('M10', 'flat'), { lengthMm: 4 }, 'The bolt must be longer than its head.'],
  ] as const) {
    const id = commands.addMechanical(docStore, { part, transform: at(0) });
    const node = docStore.project.nodes[id] as MechanicalNode;
    expect(changePart(node, { ...part, ...patch })).toBe(message);
    expect(docStore.project.nodes[id]).toBe(node);
  }
});

it('restores the requested key after a temporary shallow head and reports the cut in inches', () => {
  const part = boltOf('M6', 'socket');
  const id = commands.addMechanical(docStore, { part, transform: at(0) });
  const node = () => docStore.project.nodes[id] as MechanicalNode;
  useWorkspace.setState({ units: 'in' });
  try {
    expect(changePart(node(), { ...part, headHighMm: 2 })).toBeNull();
    expect(node().part).toMatchObject({ keyDeepMm: 1.6 });
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('0.063 in'), 'info');
    const saved = node().part;
    if (saved.type !== 'bolt') throw Error('Missing bolt');
    const input = hardwareInput(saved);
    if (input.type !== 'bolt') throw Error('Missing input');
    expect(changePart(node(), { ...input, headHighMm: part.headHighMm })).toBeNull();
    expect(node().part).toEqual(part);
  } finally { useWorkspace.setState({ units: 'mm' }); }
});

it('stops a thicker wheel without a collar from hitting the other collar', async () => {
  const part = gearOf('wheel', { teeth: 20, moduleMm: 2, hubMm: 42, hubHighMm: 7 });
  const id = commands.addMechanical(docStore, { part, transform: at(0) });
  const second = gearFor(part, 'wheel', 20);
  const other = await added(() => addBeside(docStore.project.nodes[id] as MechanicalNode, second));
  const node = () => docStore.project.nodes[other] as MechanicalNode;
  expect(second.hubHighMm).toBe(0);
  expect(changePart(node(), { ...second, wideMm: part.wideMm + 2 })).toMatch(/collar would hit/);
  expect(node().part).toEqual(second);
});

it('checks a collar added to the second wheel and later widened at working distance', async () => {
  const part = gearOf('wheel', { teeth: 20, moduleMm: 2, hubMm: 42, hubHighMm: 7 });
  const id = commands.addMechanical(docStore, { part, transform: at(0) });
  const second = gearFor(part, 'wheel', 20);
  const other = await added(() => addBeside(docStore.project.nodes[id] as MechanicalNode, second));
  const node = () => docStore.project.nodes[other] as MechanicalNode;
  const collar = { ...second, ...hubFor(second, true) };
  const wide = { ...collar, hubMm: 42 };
  expect(changePart(node(), wide)).toMatch(/collar would hit/);
  expect(node().part).toEqual(second);
  expect(changePart(node(), collar)).toBeNull();
  expect(changePart(node(), wide)).toMatch(/collar would hit/);
  expect(node().part).toEqual(collar);
  commands.setTransform(docStore, other, at(60));
  expect(changePart(node(), wide)).toBeNull();
});

it('ignores a wheel at the same working distance on a different plate', () => {
  commands.addPlate(docStore);
  const part = gearOf('wheel', { teeth: 20, moduleMm: 4, hubMm: 84, hubHighMm: 7 });
  commands.addMechanical(docStore, { part, transform: at(110) });
  const id = commands.addMechanical(docStore, { part: gearFor(part, 'wheel', 20), transform: at(190) });
  expect(changePart(docStore.project.nodes[id] as MechanicalNode, part)).toBeNull();
});

it('keeps the standard socket through the lying-down checkbox round trip', () => {
  const part = boltOf('M6', 'socket');
  const id = commands.addMechanical(docStore, { part, transform: at(0) });
  for (const lying of [true, false]) {
    const node = docStore.project.nodes[id] as MechanicalNode;
    if (node.part.type !== 'bolt') throw Error('Missing bolt');
    expect(changePart(node, { ...node.part, lying }, 'lying')).toBeNull();
    expect((docStore.project.nodes[id] as MechanicalNode).part).toEqual({ ...part, lying });
  }
});
