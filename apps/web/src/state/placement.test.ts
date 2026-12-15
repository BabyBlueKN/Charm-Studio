import { describe, expect, it } from 'vitest';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import type { Vec3 } from '@charm-studio/core';
import { artTarget, footprint, shapePlan, type Hit, type Picker } from './placement';

const square = (x0: number, y0: number, x1: number, y1: number) => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][], holes: [] });
const at = { clientX: 0, clientY: 0 };
/** A straight-down view ray at (x, y), with what it hits. */
const down = (x: number, y: number, hits: Record<string, Hit> = {}, front?: string): Picker => ({
  pick: (_e, _h, only) => (only ? hits[only] ?? null : front ? hits[front] ?? null : null),
  pickPlane: (_e, o, n): Vec3 | null => (Math.abs(n[2]) < 1e-9 ? null : [x, y, o[2] - ((x - o[0]) * n[0] + (y - o[1]) * n[1]) / n[2]]),
});
const setup = () => {
  const s = new DocumentStore(createProject());
  const stamp = commands.addCookieSet(s, { name: 'A', cutter: false, handle: false, artwork: { detail: [square(-5, -5, 5, 5)], silhouette: [square(-20, -20, 20, 20)], source: null } }).stampId;
  const box = commands.addPrimitive(s, 'box', { offset: [100, 0, 0] });
  return { s, stamp, box };
};

describe('placement modes', () => {
  it('auto uses the face under the pointer, else the snapped plate point with the offset', () => {
    const { s, box } = setup();
    const hit: Hit = { id: box, point: [100, 0, 20], normal: [0, 0, 1] };
    expect(shapePlan(down(100, 0, { [box]: hit }, box), at, s.project, [], 'box', { mode: 'auto', offsetMm: 0, snapMm: 1 })).toMatchObject({ ok: true, on: 'face', hit });
    const plate = shapePlan(down(3.4, -2.6), at, s.project, [], 'box', { mode: 'auto', offsetMm: 2.5, snapMm: 1 });
    expect(plate.ok && plate.on === 'plane' && plate.transform.position).toEqual([3, -3, 2.5]);
    const exact = shapePlan(down(3.4, -2.6), at, s.project, [], 'box', { mode: 'auto', offsetMm: 0, snapMm: null });
    expect(exact.ok && exact.on === 'plane' && exact.transform.position).toEqual([3.4, -2.6, 0]);
  });

  it('selected takes only the selected object, through what is in front of it', () => {
    const { s, stamp, box } = setup();
    const hits: Record<string, Hit> = { [box]: { id: box, point: [1, 1, 9], normal: [0, 0, 1] }, [stamp]: { id: stamp, point: [1, 1, 4], normal: [0, 0, 1] } };
    const o = { mode: 'selected', offsetMm: 0, snapMm: 1 } as const;
    expect(shapePlan(down(1, 1, hits, box), at, s.project, [stamp], 'box', o)).toMatchObject({ ok: true, hit: hits[stamp] });
    expect(shapePlan(down(1, 1, {}, undefined), at, s.project, [box], 'box', o)).toMatchObject({ ok: false });
    expect(shapePlan(down(1, 1, hits, box), at, s.project, [], 'box', o)).toMatchObject({ ok: false });
  });

  it('workplane ignores objects and places on the active plane, in its own axes', () => {
    const { s, box } = setup();
    commands.setWorkplane(s, { origin: [10, 0, 5], normal: [0, 0, 1], xDir: [0, 1, 0] });
    const hits = { [box]: { id: box, point: [1, 1, 9] as Vec3, normal: [0, 0, 1] as Vec3 } };
    const r = shapePlan(down(12.3, 4.2, hits, box), at, s.project, [], 'box', { mode: 'workplane', offsetMm: 1, snapMm: 1 });
    expect(r.ok && r.on === 'plane' && r.transform.position.map((v) => +v.toFixed(6))).toEqual([12, 4, 6]);
  });

  it('free keeps the exact point, upright, on a sloped face too', () => {
    const { s, box } = setup();
    const hits = { [box]: { id: box, point: [1.234, 5.678, 9.1] as Vec3, normal: [0.6, 0, 0.8] as Vec3 } };
    const r = shapePlan(down(1.234, 5.678, hits, box), at, s.project, [], 'box', { mode: 'free', offsetMm: 0, snapMm: 1 });
    if (!r.ok || r.on !== 'plane') throw new Error('expected a plane');
    expect(r.transform.rotation).toEqual([0, 0, 0]);
    const f = footprint('box', r.transform);
    expect((f[0]![0] + f[2]![0]) / 2).toBeCloseTo(1.234, 6);
    expect((f[0]![1] + f[2]![1]) / 2).toBeCloseTo(5.678, 6);
    expect(f[0]![2]).toBeCloseTo(9.1, 6);
  });

  it('artwork goes to the stamp under the pointer, or to the selected stamp behind another object', () => {
    const { s, stamp, box } = setup();
    const p = s.project;
    const front = down(3, 4, { [box]: { id: box, point: [3, 4, 30], normal: [0, 0, 1] } }, box);
    expect(artTarget(front, at, p, [stamp], 'auto')).toMatchObject({ ok: false, reason: 'Drop on a stamp' });
    const t = artTarget(front, at, p, [stamp], 'selected');
    const n = p.nodes[stamp]!;
    if (!t.ok || n.kind !== 'stamp') throw new Error('expected the stamp');
    const x = 3 - n.transform.position[0], y = 4 - n.transform.position[1];
    expect(t.at[0]).toBeCloseTo(n.settings.mirror ? -x : x, 6);
    expect(t.at[1]).toBeCloseTo(y, 6);
    expect(artTarget(down(500, 500), at, p, [stamp], 'selected')).toMatchObject({ ok: false });
    expect(artTarget(front, at, p, [box], 'selected')).toMatchObject({ ok: false });
    commands.setLocked(s, [stamp], true);
    expect(artTarget(front, at, s.project, [stamp], 'selected')).toMatchObject({ ok: false, reason: expect.stringContaining('locked') as string });
  });
});
