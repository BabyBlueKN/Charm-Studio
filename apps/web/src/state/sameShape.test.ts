import { createProject, identityTransform, packed, scaledPositions, type MeshNode, type Project } from '@charm-studio/document';
import { describe, expect, it } from 'vitest';
import { changeOf, placesOf, sentOf, untouched, type Sent } from './sameShape';

function mesh(id: string, x: number, h = 40): MeshNode {
  const t = identityTransform();
  t.position = [x, 0, 0];
  return { id, kind: 'mesh', name: id, parentId: null, transform: t, visible: true, locked: false, role: 'solid', color: '#ffffff', positions: packed(Float32Array.from([0, 0, 0, 20, 0, 0, 0, 30, 0, 0, 0, h])), indices: packed(Uint32Array.from([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3])), paint: { of: '0101', colours: [{ hex: '#ff0000', filamentId: 'a' }, { hex: '#00ff00', filamentId: 'b' }] } };
}
function design(...nodes: MeshNode[]): { p: Project; sent: Sent[] } {
  const p = createProject('Toy');
  for (const n of nodes) { p.nodes[n.id] = n; p.rootIds.push(n.id); }
  return { p, sent: nodes.map((n) => sentOf(`0.${n.id}`, n, p)) };
}
const put = (p: Project, id: string, change: Partial<MeshNode>): Project => ({ ...p, nodes: { ...p.nodes, [id]: { ...(p.nodes[id] as MeshNode), ...change } } });

describe('what the 3D Editor changed', () => {
  it('detects a new filament color on painted triangles even after reopening', () => {
    const { p, sent } = design(mesh('a', 0));
    p.printing.filaments = [{ id: 'a', hex: '#0000ff' } as Project['printing']['filaments'][number]];
    expect(changeOf(p, sent, true)).toBe('other');
    expect(changeOf(p, structuredClone(sent), true)).toBe('other');
  });
  it('a chosen filament written in capital letters is no change, also against a link saved before', () => {
    const { p, sent } = design(mesh('a', 0));
    // Without filaments the mark is the one of the triangles and their colors alone, as links were saved before.
    p.printing.filaments = [{ id: 'a', hex: '#FF0000' }, { id: 'b', hex: '#00FF00' }] as Project['printing']['filaments'];
    expect(changeOf(p, structuredClone(sent), true)).toBe('none');
  });
  it('an automatic match is no change, however its color is written', () => {
    const { p, sent } = design({ ...mesh('a', 0), paint: { of: '0101', colours: [{ hex: '#ff0000', filamentId: 'a', near: '#FE0000' }, { hex: '#00ff00', filamentId: null }] } });
    p.printing.filaments = [{ id: 'a', hex: '#fe0000' } as Project['printing']['filaments'][number]];
    expect(changeOf(p, structuredClone(sent), true)).toBe('none');
  });
  it('counts a different assigned filament even if both colors match', () => {
    const n = mesh('a', 0), { p, sent } = design(n);
    p.printing.filaments = ['a', 'c'].map((id) => ({ id, hex: '#ff0000' } as Project['printing']['filaments'][number]));
    expect(changeOf(p, sent, true)).toBe('none');
    const paint = structuredClone(n.paint!);
    paint.colours[0]!.filamentId = 'c';
    expect(changeOf(put(p, 'a', { paint }), structuredClone(sent), true)).toBe('other');
  });
  it('counts clearing the last assigned filament even when the color stays the same', () => {
    const n = mesh('a', 0);
    n.paint!.colours[1]!.filamentId = null;
    const { p, sent } = design(n);
    p.printing.filaments = [{ id: 'a', hex: '#ff0000' } as Project['printing']['filaments'][number]];
    const paint = structuredClone(n.paint!);
    paint.colours[0]!.filamentId = null;
    expect(changeOf(put(p, 'a', { paint }), structuredClone(sent), true)).toBe('other');
  });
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
    const { p } = design(mesh('a', 0)), turned = put(p, 'a', { transform: { ...identityTransform(), rotation: [0, 0, 90] } }), sent = [sentOf('0', turned.nodes['a']!, turned)];
    expect(changeOf(turned, sent, false)).toBe('none');
    const c = changeOf(put(turned, 'a', { transform: { ...identityTransform(), rotation: [0, 0, 180] } }), sent, false) as { pose: number[] };
    c.pose.forEach((v, i) => expect(v).toBeCloseTo([0, -1, 0, 1, 0, 0, 0, 0, 1][i]!, 5));
  });
  it('other triangles or colors, a mirror, and a part more or less are another shape', () => {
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
  it('a mirror that went along already is not another shape each time', () => {
    const { p } = design(mesh('a', 0)), mirrored = put(p, 'a', { transform: { ...identityTransform(), mirror: [true, false, false] } }), sent = [sentOf('0', mirrored.nodes['a']!, mirrored)];
    expect(changeOf(mirrored, sent, false)).toBe('none');
    expect(changeOf(p, sent, false)).toBe('other');
    const wide = put(mirrored, 'a', { positions: scaledPositions(mirrored.nodes['a'] as MeshNode, [2, 1, 1]) });
    expect(changeOf(wide, sent, false)).toMatchObject({ pose: [2, 0, 0, 0, 1, 0, 0, 0, 1] });
  });
  it('the color of a part that has no painted triangles counts, given to it or by its filament', () => {
    const { p } = design(mesh('a', 0)), plain = put(p, 'a', { paint: undefined }), sent = [sentOf('0', plain.nodes['a']!, plain)];
    expect(changeOf(plain, sent, false)).toBe('none');
    expect(changeOf(put(plain, 'a', { color: '#112233' }), sent, false)).toBe('other');
    const slot = { id: 's', hex: '#abcdef' } as Project['printing']['filaments'][number], given: Project = { ...put(plain, 'a', { filamentId: 's' }), printing: { ...plain.printing, filaments: [slot] } }, other = { ...given, printing: { ...given.printing, filaments: [{ ...slot, hex: '#123456' }] } };
    expect(changeOf(given, [sentOf('0', given.nodes['a']!, given)], false)).toBe('none');
    expect(changeOf(other, [sentOf('0', given.nodes['a']!, given)], false)).toBe('other');
  });
  it('a part with another filament for a color of its own is not replaced', () => {
    const { p, sent } = design(mesh('a', 0)), n = p.nodes['a'] as MeshNode, other = put(p, 'a', { paint: { ...n.paint!, colours: n.paint!.colours.map((c) => ({ ...c, filamentId: 'z' })) } });
    expect(untouched(p, sent, false)).toBe(true);
    expect(changeOf(other, sent, false)).toBe('none');
    expect(untouched(other, sent, false)).toBe(false);
  });
  it('new parts go where the ones before were put, and nowhere when those were laid apart', () => {
    const { p, sent } = design(mesh('a', 0), mesh('b', 30)), at = (q: Project, id: string, x: number): Project => put(q, id, { transform: { ...identityTransform(), position: [x, 0, 0] } });
    expect(placesOf(at(at(p, 'a', 10), 'b', 40), sent, ['0.a', '0.b.1', '0.b.2'])).toEqual([[10, 0, 0], [10, 0, 0], [10, 0, 0]]);
    expect(placesOf(at(p, 'b', 90), sent, ['0.b', '0.a'])).toEqual([[60, 0, 0], [0, 0, 0]]);
    expect(placesOf(at(p, 'b', 90), sent, ['0.a', '0.b.1'])).toBeNull();
  });
  it.each([12.36, 24.803])('a point moved to %s mm is a new shape after reopening', (x) => {
    const { p, sent } = design(mesh('a', 0, 100));
    const changed = put(p, 'a', { positions: packed(Float32Array.from([0, 0, 0, 20, 0, 0, x, 30, 0, 0, 0, 100])) });
    const reopened = JSON.parse(JSON.stringify(changed)) as Project;
    expect(changeOf(reopened, sent, false)).toBe('other');
    expect(untouched(reopened, sent, true)).toBe(false);
  });
  it('checks the last point even on a large resize', () => {
    const { p, sent } = design(mesh('a', 0, 5000));
    const positions = packed(Float32Array.from([0, 0, 0, 40, 0, 0, 0, 60, 0, 0.02, 0, 10000]));
    expect(changeOf(put(p, 'a', { positions }), sent, true)).toBe('other');
  });
  it('keeps a large resize and turn but rejects a slight extra turn on just one part', () => {
    const { p, sent } = design(mesh('a', 0, 7000), mesh('b', 0, 7000));
    const turn = (q: Project, id: string, degrees: number) => put(q, id, {
      positions: scaledPositions(p.nodes[id] as MeshNode, [1.3, 0.8, 1.23456]),
      transform: { ...identityTransform(), rotation: [degrees, 17, 36] },
    });
    const both = turn(turn(p, 'a', 21), 'b', 21);
    expect(changeOf(both, sent, true)).toHaveProperty('pose');
    expect(changeOf(turn(both, 'b', 21.001), sent, true)).toBe('other');
  });
  it('checks the points after a reload', () => {
    const { p, sent } = design(mesh('a', 0));
    const stored = structuredClone(sent);
    const bent = put(p, 'a', { positions: packed(Float32Array.from([0, 0, 0, 20, 0, 0, 5, 30, 0, 0, 0, 40])) });
    expect(changeOf(bent, stored, true)).toBe('other');
    expect(changeOf(p, stored, true)).toBe('none');
    expect(changeOf(put(p, 'a', { positions: scaledPositions(p.nodes.a as MeshNode, [2, 1, 1]) }), stored, true)).toHaveProperty('pose');
  });
  it('keeps the saved link small, knows a new size after a reload, also turned and mirrored, and still sees a bend', () => {
    const many = (bend = 0): Float32Array => Float32Array.from({ length: 3000 }, (_, i) => { const t = Math.floor(i / 3); return [30 * Math.cos(t), 20 * Math.sin(t) + (t > 700 ? bend : 0), t / 10 - 50][i % 3]!; });
    const node = { ...mesh('a', 0), positions: packed(many()) }, mirror: [boolean, boolean, boolean] = [true, false, false];
    const { p, sent } = design({ ...node, transform: { ...node.transform, mirror } }), now = p.nodes.a as MeshNode, stored = (): Sent[] => JSON.parse(JSON.stringify(sent)) as Sent[];
    const big = put(p, 'a', { positions: scaledPositions(now, [1.3, 0.8, 2]) }), change = changeOf(big, stored(), true) as { pose: number[] };
    change.pose.forEach((v, i) => expect(v).toBeCloseTo([1.3, 0, 0, 0, 0.8, 0, 0, 0, 2][i]!, 5));
    expect(changeOf(put(big, 'a', { transform: { ...now.transform, rotation: [10, 20, 30] } }), stored(), true)).toHaveProperty('pose');
    expect(changeOf(big, sent, true)).toHaveProperty('pose');
    expect(changeOf(put(p, 'a', { positions: packed(many(0.5)) }), stored(), true)).toBe('other');
    expect(changeOf(put(p, 'a', { positions: packed(many(0.5)) }), sent, true)).toBe('other');
    expect(JSON.stringify(stored()).length).toBeLessThan(1200);
  });
  it('a size or a turn that is put back by hand changes nothing, with the cuts as well', () => {
    for (let k = 1; k <= 60; k++) {
      const by = 1 + k / 37, deg = 3.7 * k, start = design(mesh('a', 0, 40.3), mesh('b', 30, 17.9));
      const p = put(start.p, 'b', { transform: { ...start.p.nodes.b!.transform, rotation: [k, 2 * k, 11] } }), sent = ['a', 'b'].map((id) => sentOf(`0.${id}`, p.nodes[id]!, p));
      const sized = (from: Project, f: number): Project => ['a', 'b'].reduce((q, id) => { const n = q.nodes[id] as MeshNode, [u, v, w] = n.transform.position; return put(q, id, { positions: scaledPositions(n, [f, f, f]), transform: { ...n.transform, position: [u * f, v * f, w * f] } }); }, from);
      const there = sized(p, by), back = sized(there, 1 / by);
      expect(changeOf(there, sent, true)).toHaveProperty('pose');
      expect(changeOf(back, sent, true)).toBe('none');
      expect(changeOf(back, JSON.parse(JSON.stringify(sent)) as Sent[], true)).toBe('none');
      const [x, y, z] = p.nodes.b!.transform.rotation, turned = put(p, 'b', { transform: { ...p.nodes.b!.transform, rotation: [x + deg - deg + 1e-7, y, z + 360] } });
      expect(changeOf(turned, sent, true)).toBe('none');
    }
  });
  it('a link from before goes by the size once, and by every point from then on', () => {
    const { p, sent } = design(mesh('a', 0)), old = [{ ...structuredClone(sent[0]!), geometry: undefined }];
    const at = (x: number): Project => put(p, 'a', { positions: packed(Float32Array.from([0, 0, 0, 20, 0, 0, x, 30, 0, 0, 0, 40])) });
    expect(changeOf(at(50), structuredClone(old), true)).toBe('other');
    expect(changeOf(p, old, true)).toBe('none');
    expect(changeOf(at(5), old, true)).toBe('other');
  });
});
