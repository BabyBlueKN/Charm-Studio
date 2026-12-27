import { createProject, identityTransform, packed, scaledPositions, type MeshNode, type Project } from '@charm-studio/document';
import { describe, expect, it } from 'vitest';
import { changeOf, sentOf, type Sent } from './sameShape';

function mesh(id: string, x: number, h = 40): MeshNode {
  const t = identityTransform();
  t.position = [x, 0, 0];
  return { id, kind: 'mesh', name: id, parentId: null, transform: t, visible: true, locked: false, role: 'solid', color: '#ffffff', positions: packed(Float32Array.from([0, 0, 0, 20, 0, 0, 0, 30, 0, 0, 0, h])), indices: packed(Uint32Array.from([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3])), paint: { of: '0101', colours: [{ hex: '#ff0000', filamentId: 'a' }, { hex: '#00ff00', filamentId: 'b' }] } };
}
function design(...nodes: MeshNode[]): { p: Project; sent: Sent[] } {
  const p = createProject('Toy');
  for (const n of nodes) { p.nodes[n.id] = n; p.rootIds.push(n.id); }
  return { p, sent: nodes.map((n) => sentOf(`0.${n.id}`, n)) };
}
const put = (p: Project, id: string, change: Partial<MeshNode>): Project => ({ ...p, nodes: { ...p.nodes, [id]: { ...(p.nodes[id] as MeshNode), ...change } } });

describe('what the 3D Editor changed', () => {
  it('moving a model, or renaming it, changes nothing', () => {
    const { p, sent } = design(mesh('a', 0));
    expect(changeOf(p, sent, false)).toBe('none');
    expect(changeOf(put(p, 'a', { name: 'Other', transform: { ...identityTransform(), position: [50, 5, 9] } }), sent, false)).toBe('none');
  });
  it('a size and a turn come as one change', () => {
    const { p, sent } = design(mesh('a', 0)), n = p.nodes['a'] as MeshNode;
    const c = changeOf(put(p, 'a', { positions: scaledPositions(n, [2, 1, 1]), transform: { ...identityTransform(), rotation: [0, 0, 90] } }), sent, false);
    expect(c).toHaveProperty('pose');
    // Twice as wide, then turned: x goes to y.
    (c as { pose: number[] }).pose.forEach((v, i) => expect(v).toBeCloseTo([0, -1, 0, 2, 0, 0, 0, 0, 1][i]!, 5));
  });
  it('a turn that went along already is not one again, and the next one counts from there', () => {
    const { p } = design(mesh('a', 0)), turned = put(p, 'a', { transform: { ...identityTransform(), rotation: [0, 0, 90] } }), sent = [sentOf('0', turned.nodes['a'] as MeshNode)];
    expect(changeOf(turned, sent, false)).toBe('none');
    const c = changeOf(put(turned, 'a', { transform: { ...identityTransform(), rotation: [0, 0, 180] } }), sent, false) as { pose: number[] };
    c.pose.forEach((v, i) => expect(v).toBeCloseTo([0, -1, 0, 1, 0, 0, 0, 0, 1][i]!, 5));
  });
  it('other triangles or colours, a mirror, and a part more or less are another shape', () => {
    const { p, sent } = design(mesh('a', 0), mesh('b', 30)), n = p.nodes['a'] as MeshNode;
    expect(changeOf(put(p, 'a', { paint: { ...n.paint!, of: '0111' } }), sent, true)).toBe('other');
    expect(changeOf(put(p, 'a', { indices: packed(Uint32Array.from([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 3, 2])) }), sent, true)).toBe('other');
    expect(changeOf(put(p, 'a', { transform: { ...identityTransform(), mirror: [true, false, false] } }), sent, true)).toBe('other');
    expect(changeOf({ ...p, rootIds: ['a'], nodes: { a: n } }, sent, true)).toBe('other');
    const more = mesh('c', 0);
    expect(changeOf({ ...p, rootIds: ['a', 'b', 'c'], nodes: { ...p.nodes, c: more } }, sent, true)).toBe('other');
    expect(changeOf({ ...p, rootIds: ['a', 'b', 'c'], nodes: { ...p.nodes, c: { ...more, visible: false } } }, sent, true)).toBe('none');
  });
  it('parts of a split may be laid apart; the pieces of one model may not', () => {
    const { p, sent } = design(mesh('a', 0), mesh('b', 30)), moved = put(p, 'b', { transform: { ...identityTransform(), position: [90, 0, 0] } });
    expect(changeOf(moved, sent, true)).toBe('none');
    expect(changeOf(moved, sent, false)).toBe('other');
  });
  it('all parts twice as large, and as far apart, are the whole model twice as large', () => {
    const { p, sent } = design(mesh('a', 0), mesh('b', 30));
    let big = p;
    for (const [id, x] of [['a', 0], ['b', 60]] as const) big = put(big, id, { positions: scaledPositions(p.nodes[id] as MeshNode, [2, 2, 2]), transform: { ...identityTransform(), position: [x, 0, 0] } });
    expect(changeOf(big, sent, false)).toMatchObject({ pose: [2, 0, 0, 0, 2, 0, 0, 0, 2] });
    expect(changeOf(put(big, 'b', p.nodes['b'] as MeshNode), sent, true)).toBe('other');
  });
});
