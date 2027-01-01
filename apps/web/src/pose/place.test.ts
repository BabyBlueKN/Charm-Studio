/** Where the parts beside a figure are, and whether its gloves still fit. */
import { expect, it } from 'vitest';
import { mat4 } from '@charm-studio/core';
import { commands, createProject, DocumentStore, makePrimitiveNode, packed, worldMatrix, type GroupNode, type MeshNode } from '@charm-studio/document';
import { partsBeside, standAgain } from './place';
import { seamOff } from './seam';

const at = (x: number, z = 0): MeshNode => { const n = { ...makePrimitiveNode('box', 'Part', '#c08060'), kind: 'mesh' as const, positions: packed(Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0])), indices: packed(Uint32Array.from([0, 1, 2])) } as unknown as MeshNode; n.transform = { ...n.transform, position: [x, 0, z] }; return n; };

/** The app puts no opened model in a group by itself; a design from elsewhere may have one. */
const put = (store: DocumentStore, parts: MeshNode[], position: [number, number, number], rotation: [number, number, number] = [0, 0, 0]): string => {
  const group = { ...makePrimitiveNode('box', 'Group', '#c08060'), kind: 'group' as const, op: 'union' as const, childIds: parts.map((n) => n.id) } as unknown as GroupNode;
  group.transform = { ...group.transform, position, rotation };
  store.transact('Group', (d) => { d.nodes[group.id] = group; d.rootIds = [...d.rootIds.filter((id) => !group.childIds.includes(id)), group.id]; for (const id of group.childIds) d.nodes[id]!.parentId = group.id; });
  return group.id;
};

it('a part in a group is looked for where it is seen, and one in a hidden group is not', () => {
  const p = createProject(), nodes = [at(5), at(20), at(30)], store = new DocumentStore(p);
  for (const n of nodes) { p.nodes[n.id] = n; p.rootIds.push(n.id); }
  store.load(p);
  const [figure, skirt, other] = nodes as [MeshNode, MeshNode, MeshNode], places = (): number[] => partsBeside(store.project, figure.id).map((b) => mat4.transformPoint(b.at, [0, 0, 0])[0]).sort((a, b) => a - b);
  expect(places()).toEqual([15, 25]);
  const group = put(store, [skirt, other], [100, 0, 0]);
  expect(places()).toEqual([115, 125]);
  commands.setVisible(store, [group], false);
  expect(places()).toEqual([]);
});
it('a figure stands on the plate again, one that hung in the air stays there, and none reaches below it', () => {
  for (const [z, before, after, want] of [[0, 0, 2, -2], [3, -3, -5, 5], [10, -1, -4, 10], [10, -1, -12, 12]] as const) { const p = createProject(), n = at(0, z); p.nodes[n.id] = n; p.rootIds.push(n.id); standAgain(p, n.id, before, after); expect(n.transform.position[2]).toBe(want); }
});
it('a figure in a group that is turned and lifted comes down straight, too', () => {
  const p = createProject(), n = at(2, 1), store = new DocumentStore(p);
  p.nodes[n.id] = n; p.rootIds.push(n.id); store.load(p);
  put(store, [n], [0, 0, 7], [90, 0, 0]);
  const was = mat4.transformPoint(worldMatrix(store.project, n.id), [0, 0, 0]);
  store.transact('Stand', (d) => standAgain(d, n.id, -was[2], 3 - was[2]));
  const is = mat4.transformPoint(worldMatrix(store.project, n.id), [0, 0, 0]);
  [was[0], was[1], was[2] - 3].forEach((v, d) => expect(is[d]).toBeCloseTo(v, 5));
});
it('turned gloves do not fit until their shape is back', () => {
  const p = createProject(), n = at(0), turned = { id: n.id, was: n.positions };
  expect(seamOff(p, turned)).toBe(false);
  p.nodes[n.id] = n;
  expect(seamOff(p, turned)).toBe(false);
  p.nodes[n.id] = { ...n, positions: 'other' };
  expect(seamOff(p, turned)).toBe(true);
  expect(seamOff(p, null)).toBe(false);
});
