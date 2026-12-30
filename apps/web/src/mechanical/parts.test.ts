/** A second gear beside one that is turned, mirrored or in a group: where it is seen, the two run together. */
import { beforeEach, expect, it, vi } from 'vitest';
import { mat4, type Vec3 } from '@charm-studio/core';
import { boltOf, commands, createProject, gearFor, gearOf, isMirrored, pairPlace, transformToMatrix, worldMatrix, type GearPart, type MechanicalNode, type Transform } from '@charm-studio/document';
vi.mock('../state/app', async () => { const d = await import('@charm-studio/document'); return { docStore: new d.DocumentStore(d.createProject()), toast: () => undefined }; });
vi.mock('../state/actions', () => ({ freePlace: async () => [0, 0, 0], setSelection: () => undefined }));
import { docStore } from '../state/app';
import { addApart, addBeside } from './parts';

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
