import { describe, expect, it } from 'vitest';
import { duoLockBackingMm, lockParts } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, parseProject, serializeProject, type ProfileRegion, type StampMode } from './index';

const square = (r: number): ProfileRegion => ({ outer: [[-r, -r], [r, -r], [r, r], [-r, r]], holes: [] });
const set = (mode: StampMode = 'deboss') => {
  const s = new DocumentStore(createProject());
  const ids = commands.addCookieSet(s, { name: 'Lock', mode, artwork: { source: null, detail: [square(20)], silhouette: [square(30)] } });
  const stamp = () => { const n = s.project.nodes[ids.stampId]!; if (n.kind !== 'stamp') throw new Error(); return n.settings; };
  const cutter = () => { const n = s.project.nodes[ids.cutterId!]!; if (n.kind !== 'cutter') throw new Error(); return n.settings; };
  return { s, id: ids.stampId, stamp, cutter };
};

describe('the lock between a stamp and its cutter (owner, 2026-12-16)', () => {
  it('is off in a new set, and on and off again leaves the set as it was', () => {
    const { s, id, stamp, cutter } = set();
    expect(stamp().duoLock).toBeUndefined();
    expect(cutter().keepLockHoles).toBeUndefined();
    const before = JSON.stringify(s.project.nodes);
    commands.setSetParts(s, id, { duoLock: true });
    expect(stamp().duoLock).toBe(true);
    expect(stamp().backingMm).toBe(4);
    const saved = parseProject(serializeProject(s.project)).nodes[id]!;
    expect(saved.kind === 'stamp' && saved.settings.duoLock).toBe(true);
    commands.setSetParts(s, id, { duoLock: false });
    expect(JSON.stringify(s.project.nodes)).toBe(before);
  });
  it('makes a stamp that is too thin for its grooves thick enough, in the same undo step', () => {
    const { s, id, stamp } = set('emboss');
    commands.setSetParts(s, id, { hole: false });
    commands.setStampSettings(s, id, { backingMm: 6.5 });
    const was = stamp().backingMm;
    expect(was).toBeLessThan(duoLockBackingMm(stamp().detailMm));
    commands.setSetParts(s, id, { duoLock: true });
    expect(stamp().backingMm).toBe(duoLockBackingMm(stamp().detailMm));
    s.undo();
    expect(stamp().backingMm).toBe(was);
  });
  it('keeps the holes in the cutter on their own, also in a cutter that comes later', () => {
    const { s, id, cutter } = set();
    commands.setSetParts(s, id, { keepLockHoles: true });
    expect(cutter().keepLockHoles).toBe(true);
    commands.setSetParts(s, id, { keepLockHoles: false });
    expect('keepLockHoles' in cutter()).toBe(false);
    commands.setSetParts(s, id, { cutter: false });
    const { cutterIds } = commands.setSetParts(s, id, { cutter: true, keepLockHoles: true });
    const c = s.project.nodes[cutterIds[0]!]!;
    expect(c.kind === 'cutter' && c.settings.keepLockHoles).toBe(true);
  });
  it('cannot be mirrored, because the lock turns one way only', () => {
    const { s, id } = set();
    const flip = { mirror: [true, false, false] as [boolean, boolean, boolean] };
    commands.setTransform(s, id, flip);
    expect(() => commands.setSetParts(s, id, { duoLock: true })).toThrow(/cannot be mirrored/);
    commands.setTransform(s, id, { mirror: [false, false, false] });
    commands.setSetParts(s, id, { duoLock: true });
    expect(() => commands.setTransform(s, id, flip)).toThrow(/cannot be mirrored/);
    expect(() => commands.mirror(s, [id], 0, () => ({ min: [0, 0, 0], max: [1, 1, 1] }))).toThrow(/cannot be mirrored/);
    expect(() => commands.setTransform(s, id, { position: [5, 0, 0] })).not.toThrow();
  });
  it('does not go with the push-on handle', () => {
    const { s, id } = set();
    commands.setSetParts(s, id, { duoLock: true });
    expect(() => commands.setSetParts(s, id, { lock: false })).toThrow(/twist-in handle or the flat handle/);
    commands.setSetParts(s, id, { hole: false });
    expect(() => commands.setSetParts(s, id, { hole: true })).not.toThrow();
  });
  it('keeps supports off for loose locks, including inside a group', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addLockParts(s, [{ part: lockParts[0]!.id, at: [0, 0] }]);
    commands.setSupport(s, ids[0]!, 'tree');
    expect(s.project.nodes[ids[0]!]!.support).toBeUndefined();
    const group = commands.group(s, ids);
    commands.setSupport(s, group, 'normal');
    expect(s.project.nodes[group]!.support).toBeUndefined();
  });
  it('adds loose parts with names of their own, and they survive saving', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addLockParts(s, lockParts.flatMap((p) => Array.from({ length: p.count }, (_, k) => ({ part: p.id, at: [k * 30, 0] as const }))), { projectName: 'Locks for 1 stamp' });
    expect(ids).toHaveLength(10);
    const p = parseProject(serializeProject(s.project));
    expect(ids.map((id) => p.nodes[id]!.name)).toEqual(['Lever 1', 'Lever 2', 'Lock holder 1', 'Lock holder 2', 'Pin half 1', 'Pin half 2', 'Pin half 3', 'Pin half 4', 'Clip 1', 'Clip 2']);
    const raw = JSON.parse(serializeProject(s.project)) as { project?: { nodes: Record<string, { part: string }> }; nodes?: Record<string, { part: string }> };
    (raw.project ?? raw).nodes![ids[0]!]!.part = 'spring';
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/lock part/);
  });
});
