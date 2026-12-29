import { describe, expect, it } from 'vitest';
import { mechanicalDefaults as D } from '@charm-studio/defaults';
import { chosen, firstChoice, hingeOf, insertOf, knobOf, nutOf, postOf, solidRound, solidZones, type HoleChoice, type HoleType, type Project, type SceneNode } from './index';

const hole = (type: HoleType, more: Partial<HoleChoice> = {}) => chosen(firstChoice(type), more);
const at = (position: number[], rotation = [0, 0, 0]) => ({ position, rotation, mirror: [false, false, false] });
const part = (id: string, type: HoleType, more: object = {}) => ({ id, name: id, kind: 'primitive', role: 'solid', visible: true, parentId: null, transform: at([0, 0, 0]), features: [{ kind: 'hardware', id: 'f', ...hole(type), point: [1, 2, 10], normal: [0, 0, 1], turnDeg: 0 }], ...more }) as unknown as SceneNode;
const design = (...nodes: SceneNode[]) => ({ nodes: Object.fromEntries(nodes.map((n) => [n.id, n])) }) as unknown as Project;

describe('solid plastic round what holds a thread', () => {
  it('is there for inserts, for screws that cut their thread and for printed threads, and for nothing else', () => {
    expect((['insert', 'tapped', 'threaded'] as const).every((t) => solidRound(hole(t)))).toBe(true);
    expect((['through', 'countersunk', 'counterbored', 'nut', 'bearing'] as const).map((t) => solidRound(hole(t)))).toEqual([null, null, null, null, null]);
  });
  it('is twice as wide as an insert, and as thick round a thread as the screw', () => {
    const i = hole('insert', { size: 'M4' }), t = hole('tapped', { size: 'M4' });
    expect(solidRound(i)!.wideMm).toBeCloseTo(Math.max(2 * insertOf('M4').outer, i.holeMm + 2 * insertOf('M4').wall));
    expect(solidRound(t)!.wideMm).toBeCloseTo(t.holeMm + 8);
    expect(D.solid.insertWide).toBe(2);
  });
  it('is there in a post or a knob with an insert and in a printed nut, not in a spacer or a hinge', () => {
    const own = (p: object): number => solidZones(design({ id: 'm', name: 'm', kind: 'mechanical', role: 'solid', visible: true, parentId: null, transform: at([0, 0, 0]), part: p } as unknown as SceneNode), 'm').length;
    expect([own(postOf()), own(knobOf()), own(nutOf('M8', 'hex')), own(hingeOf())]).toEqual([1, 1, 1, 0]);
  });
  it('moves and turns with the part and the group it is in', () => {
    const inside = part('a', 'insert', { transform: at([10, 0, 0], [90, 0, 0]), parentId: 'g' }), group = { id: 'g', name: 'g', kind: 'group', op: 'union', role: 'solid', visible: true, parentId: null, childIds: ['a'], transform: at([0, 0, 5]) } as unknown as SceneNode;
    const [z] = solidZones(design(inside, group), 'g');
    // Turned a quarter about x, up points to the front.
    z!.at.forEach((v, k) => expect(v).toBeCloseTo([11, -10, 7][k]!));
    z!.n.forEach((v, k) => expect(v).toBeCloseTo([0, -1, 0][k]!));
  });
  it('goes away with the hole, and is not in what is taken away from a part', () => {
    expect(solidZones(design(part('a', 'insert', { features: [] })), 'a')).toEqual([]);
    expect(solidZones(design(part('a', 'insert', { role: 'hole' })), 'a')).toEqual([]);
    const off = part('a', 'insert'); (off.features![0] as { suppressed?: boolean }).suppressed = true;
    expect(solidZones(design(off), 'a')).toEqual([]);
  });
});
