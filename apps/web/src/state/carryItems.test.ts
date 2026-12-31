import { describe, expect, it, vi } from 'vitest';
import { commands, createProject, DocumentStore, type NodeId } from '@charm-studio/document';
import type { Aabb } from '@charm-studio/core';
import { artItem, artSolid, objectItem, RAISED_MM, regionsOfLoops } from './carryItems';

// The app state starts the kernel worker and storage when it is loaded; nothing here uses it.
vi.mock('./app', () => ({ docStore: { subscribe: () => () => undefined }, useApp: Object.assign(() => undefined, { subscribe: () => () => undefined, getState: () => ({}) }), toast: () => undefined, viewportRef: { current: null }, kernel: {}, storage: {} }));

const square = { outer: [[-20, -20], [20, -20], [20, 20], [-20, 20]] as [number, number][], holes: [] };
const unit = (): Aabb => ({ min: [-5, -5, 0], max: [5, 5, 10] });

describe('what can be picked up', () => {
  const s = new DocumentStore(createProject());
  const set = commands.addCookieSet(s, { name: 'A', artwork: { detail: [square], silhouette: [square], source: null } });
  const box = commands.addPrimitive(s, 'box');
  const pick = (ids: NodeId[], bounds: (id: NodeId) => Aabb | undefined = unit) => objectItem(s.project, ids, bounds, bounds);
  const reason = (ids: NodeId[]) => { const r = pick(ids); return r.ok ? null : r.reason; };
  const ofKind = (k: string) => Object.values(s.project.nodes).filter((n) => n.kind === k).map((n) => n.id);

  it('takes one unlocked object and never aims at the object itself', () => {
    const r = pick([box]);
    expect(r).toMatchObject({ ok: true, item: { kind: 'object', id: box, placing: { except: box, plateOnly: false } } });
  });

  it('keeps a stamp on the build surface, and refuses cutters and handles in plain words', () => {
    expect(pick([set.stampId])).toMatchObject({ ok: true, item: { placing: { plateOnly: true } } });
    expect(ofKind('cutter').length).toBeGreaterThan(0);
    for (const id of ofKind('cutter')) expect(reason([id])).toMatch(/cutter/);
    for (const id of ofKind('handle')) expect(reason([id])).toMatch(/handle/);
  });

  it('says why nothing, several, locked or unfinished objects cannot be picked up', () => {
    expect(reason([])).toMatch(/Select an object first/);
    expect(reason([box, set.stampId])).toMatch(/one object at a time/);
    expect(pick([box], () => undefined)).toMatchObject({ ok: false, reason: expect.stringContaining('worked out') as string });
    commands.setLocked(s, [box], true);
    expect(reason([box])).toMatch(/locked/);
    commands.setLocked(s, [box], false);
  });

  it('artwork shapes are ready at once, centered on the pointer', () => {
    const a = artItem({ kind: 'shape', shape: 'heart' }, 'Heart');
    const xs = a.outlines.flat().map((q) => q[0]), ys = a.outlines.flat().map((q) => q[1]);
    expect(Math.min(...xs) + Math.max(...xs)).toBeCloseTo(0, 9);
    expect(Math.min(...ys) + Math.max(...ys)).toBeCloseTo(0, 9);
    expect(a.ready?.origin).toBe('shape');
  });

  it('artwork can be a raised shape of its own: its exact box, at the stamp artwork height', () => {
    const s = artSolid(artItem({ kind: 'shape', shape: 'circle' }, 'Circle')), { min, max } = s.placing.body.box;
    expect([max[0] - min[0], max[1] - min[1], min[2], max[2]].map((v) => +v.toFixed(3))).toEqual([8, 8, 0, RAISED_MM]);
    expect(RAISED_MM).toBe(3);
  });

  it('sorts loops into outlines and the holes cut from them', () => {
    const sq = (r: number, x = 0): [number, number][] => [[x - r, -r], [x + r, -r], [x + r, r], [x - r, r]];
    const g = regionsOfLoops([sq(2), sq(10), sq(5), sq(3, 30)]);
    expect(g.map((q) => [q.outer[1]![0], q.holes.length])).toEqual([[2, 0], [10, 1], [33, 0]]);
  });
});
