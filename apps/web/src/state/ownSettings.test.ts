import { readFileSync } from 'node:fs';
import { createProject, identityTransform, packed, type MeshNode, type Project } from '@charm-studio/document';
import { describe, expect, it } from 'vitest';
import { FIELDS, takeOver, takesOf } from './ownSettings';
import { sentOf, type Sent } from './sameShape';

const part = (id: string, own: Partial<MeshNode> = {}): MeshNode => ({ id, kind: 'mesh', name: id, parentId: null, transform: identityTransform(), visible: true, locked: false, role: 'solid', color: '#ffffff', positions: packed(Float32Array.from([0, 0, 0, 9, 0, 0, 0, 9, 0, 0, 0, 9])), indices: packed(Uint32Array.from([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3])), ...own });
/** Parts by the name the 3D Splitter has for them, as they were sent and with nothing changed since. */
function design(...parts: [string, MeshNode][]): { p: Project; sent: Sent[] } {
  const p = createProject('Toy');
  for (const [, n] of parts) { p.nodes[n.id] = n; p.rootIds.push(n.id); }
  return { p, sent: parts.map(([key, n]) => sentOf(key, n, p)) };
}
const made = (p: Project, sent: Sent[], keys: string[], own: Partial<MeshNode> = {}) => takesOf(p, sent, keys)?.map((t, i) => { const n = part(`new ${i}`, structuredClone(own)); takeOver(n, t); return n; });

it('something was decided about every field of a mesh part', () => {
  const text = readFileSync(new URL('../../../../packages/document/src/types.ts', import.meta.url), 'utf8');
  const fields = ['interface NodeBase {', 'export interface MeshNode extends NodeBase {'].flatMap((start) => {
    const at = text.indexOf(start);
    expect(at, start).toBeGreaterThanOrEqual(0);
    return [...text.slice(at, text.indexOf('\n}', at)).matchAll(/^ {2}(\w+)\??:/gm)].map((m) => m[1]!);
  });
  expect(fields.length).toBeGreaterThan(15);
  expect(Object.keys(FIELDS).sort(), 'A new field: say in ownSettings.ts what becomes of it when a part is replaced').toEqual(fields.sort());
});

describe('what new parts take over', () => {
  const tree = { support: 'tree', brim: 'ears', seam: 'back', ironing: 'top', locked: true } as const;
  it('every piece of a part takes its print settings', () => {
    const { p, sent } = design(['0', part('a', tree)]);
    for (const n of made(p, sent, ['0.1', '0.2'])!) expect(n).toMatchObject(tree);
  });
  it('a piece that is cut again gives its own, and the others keep theirs', () => {
    const { p, sent } = design(['0.1', part('a', { brim: 'ears' })], ['0.2', part('b', { seam: 'back' })]), [a, b, c] = made(p, sent, ['0.1', '0.2.1', '0.2.2'])!;
    expect([a!.brim, a!.seam, b!.brim, b!.seam, c!.seam]).toEqual(['ears', undefined, undefined, 'back', 'back']);
  });
  it('several that become one only when they have the same', () => {
    const same = design(['0', part('a', tree)], ['0', part('b', tree)]), other = design(['0', part('a', tree)], ['0', part('b')]), pieces = design(['0.1', part('a', tree)], ['0.2', part('b')]);
    expect(made(same.p, same.sent, ['0'])![0]).toMatchObject(tree);
    for (const { p, sent } of [other, pieces]) for (const keys of [['0'], ...(p === other.p ? [['0.1', '0.2']] : [])]) expect(takesOf(p, sent, keys)).toBeNull();
  });
  it('supports that are off are the same as none', () => {
    const { p, sent } = design(['0', part('a', { support: 'off' })], ['0', part('b')]);
    expect(takesOf(p, sent, ['0'])).not.toBeNull();
  });
  it('settings of an opened file, extra shaping, text on a model, and a field nobody decided about never go over', () => {
    for (const own of [{ filePrint: { object: '1', part: 0, tallMm: 9, aboveMm: 0 } }, { features: [{ kind: 'x' }] }, { texts: { list: [], plain: {} } }, { holes: { list: [], plain: {} } }, { somethingNew: 1 }]) {
      const { p, sent } = design(['0', part('a', own as unknown as Partial<MeshNode>)]);
      expect(takesOf(p, sent, ['0'])).toBeNull();
    }
    const { p, sent } = design(['0', part('a', { features: [] })]);
    expect(takesOf(p, sent, ['0'])).not.toBeNull();
  });
  it('each color keeps the filament it was given; one color in two filaments cannot', () => {
    const paint = (...ids: string[]) => ({ of: '0101', colours: ids.map((filamentId, i) => ({ hex: ['#aa0000', '#00bb00'][i]!, filamentId })) });
    const { p, sent } = design(['0', part('a', { paint: paint('mine', 'yours') })]);
    expect(made(p, sent, ['0'], { paint: { of: '0011', colours: [{ hex: '#00BB00', filamentId: 'x' }, { hex: '#123456', filamentId: 'z' }] } })![0]).toMatchObject({ filamentId: 'yours', paint: { colours: [{ filamentId: 'yours' }, { filamentId: 'z' }] } });
    const two = design(['0', part('a', { paint: paint('mine', 'yours') })], ['0', part('b', { paint: paint('other', 'yours') })]);
    expect(takesOf(two.p, two.sent, ['0'])).toBeNull();
  });
  it('where the filament of then stays, so does the color it was the nearest one with, also when another is nearer now', () => {
    const { p, sent } = design(['0', part('a', { paint: { of: '0000', colours: [{ hex: '#aa0000', filamentId: 'red', near: '#a00000' }] } })]);
    expect(made(p, sent, ['0'], { paint: { of: '0000', colours: [{ hex: '#aa0000', filamentId: 'x', near: '#ab0101' }] } })![0]!.paint!.colours).toEqual([{ hex: '#aa0000', filamentId: 'red', near: '#a00000' }]);
  });
  it('a filament that was only the nearest one stays that, one chosen by hand is a choice in the new part too', () => {
    const { p, sent } = design(['0', part('a', { paint: { of: '0101', colours: [{ hex: '#aa0000', filamentId: 'red', near: '#a00000' }, { hex: '#00bb00', filamentId: 'mine' }] } })]);
    expect(made(p, sent, ['0'], { paint: { of: '0011', colours: [{ hex: '#aa0000', filamentId: 'x', near: '#a00000' }, { hex: '#00bb00', filamentId: 'y', near: '#00b000' }] } })![0]!.paint!.colours)
      .toEqual([{ hex: '#aa0000', filamentId: 'red', near: '#a00000' }, { hex: '#00bb00', filamentId: 'mine' }]);
  });
  it('a piece of a hidden part is shown, the same part stays hidden', () => {
    const { p, sent } = design(['0', part('a', { visible: false })]);
    expect(made(p, sent, ['0.1'])![0]!.visible).toBe(true);
    expect(made(p, sent, ['0'])![0]!.visible).toBe(false);
  });
});
