/** A second gear beside one that is turned, mirrored or in a group: where it is seen, the two run together. */
import { beforeEach, expect, it, vi } from 'vitest';
import { mat4, type Vec3 } from '@charm-studio/core';
import { boltOf, commands, createProject, gearFor, gearOf, isMirrored, pairPlace, transformToMatrix, worldMatrix, type GearPart, type MechanicalNode, type Transform } from '@charm-studio/document';
vi.mock('../state/app', async () => { const d = await import('@charm-studio/document'); return { docStore: new d.DocumentStore(d.createProject()), toast: () => undefined }; });
vi.mock('../state/actions', () => ({ freePlace: async () => [0, 0, 0], setSelection: () => undefined }));
import { docStore } from '../state/app';
import { addApart, addBeside, changePart } from './parts';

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
