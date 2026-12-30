/** Bolts, nuts and washers as numbers (W-86): the tables hold together, a design keeps them, and what cannot be made is said in words. */
import { describe, expect, it } from 'vitest';
import { BOLT_SIZES, boltDefaults as D, mechanicalDefaults as M, THREAD_SIZES } from '@charm-studio/defaults';
import { boltOf, commands, createProject, DocumentStore, HEADS, mechName, mechSize, NUT_SHAPES, nutFor, nutOf, parseProject, serializeProject, threadHolds, threadShape, validateMechanical, washerOf, type BoltHead, type BoltPart, type MechanicalNode, type MechanicalPart, type NutPart, type NutShape } from './index';

const at = { position: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], mirror: [false, false, false] as [boolean, boolean, boolean] };
const all: MechanicalPart[] = [...THREAD_SIZES.flatMap((s) => [...(Object.keys(HEADS) as BoltHead[]).map((h) => boltOf(s, h)), ...(Object.keys(NUT_SHAPES) as NutShape[]).map((n) => nutOf(s, n))]), ...BOLT_SIZES.map(washerOf)];

describe('the numbers of bolts, nuts and washers', () => {
  it('every one of the lists can be made', () => {
    for (const p of all) expect(validateMechanical(p), mechName(p)).toBeNull();
  });
  it('a washer goes on its bolt and under its head; the holes and the pitch agree with those of the other list', () => {
    for (const s of BOLT_SIZES) {
      expect(D.washers[s].inner).toBeGreaterThan(Number(s.slice(1)));
      expect(D.washers[s].inner).toBeLessThanOrEqual(M.through[s].normal);
    }
    for (const s of THREAD_SIZES) {
      expect(D.washers[s].outer).toBeGreaterThan(D.heads[s].hex.flats);
      expect(D.pitch[s]).toBe(M.pitch[s]);
      expect(D.nuts[s]).toEqual(M.nuts[s]);
    }
  });
  it('bolt and nut leave the room they say between their flanks, and still hold on to each other', () => {
    for (const s of THREAD_SIZES) {
      const b = threadShape(Number(s.slice(1)), D.pitch[s], -D.print.boltRoomMm), n = threadShape(Number(s.slice(1)), D.pitch[s], D.print.nutRoomMm);
      expect(n.inner).toBeGreaterThan(b.inner);
      expect(n.outer).toBeGreaterThan(b.outer);
      expect(b.outer - n.inner, s).toBeGreaterThan(0.2 * D.pitch[s]);
      for (const t of [b, n]) expect(t.crest + 2 * t.flank + t.root).toBeCloseTo(1, 9);
    }
    // Why the list begins at M6: the ridges of a smaller pair would hardly meet.
    expect(threadShape(5, 0.8, -D.print.boltRoomMm).outer - threadShape(5, 0.8, D.print.nutRoomMm).inner).toBeLessThan(0.15);
    expect(threadHolds(4, 0.7, 0.2, 0.25)).toBe(false);
  });
  it('is as large as its tables say', () => {
    const [x, y, z] = mechSize(boltOf('M8', 'hex', { lengthMm: 20, lying: false }));
    expect([x, y, z]).toEqual([expect.closeTo(13, 6), expect.closeTo(26 / Math.sqrt(3), 6), expect.closeTo(25.3, 6)]);
    // Lying it is cut flat 0.4 of its width under the middle; the head reaches half its width above it.
    expect(mechSize(boltOf('M8', 'hex', { lengthMm: 20, lying: true }))[2]).toBeCloseTo(3.2 + 6.5, 6);
    expect(mechSize(washerOf('M8'))).toEqual([16, 16, 1.6]);
    // The length of a flat head counts, as in shops.
    expect(mechSize(boltOf('M8', 'flat', { lengthMm: 20, lying: false }))[2]).toBeCloseTo(20, 6);
  });
  it('says in words what cannot be made', () => {
    const b = boltOf('M8', 'socket');
    for (const [patch, words] of [[{ wideMm: 200 }, /thread can be/], [{ pitchMm: 4 }, /pitch/], [{ roomMm: 0.6 }, /can be at most/], [{ lengthMm: 1 }, /length/], [{ headMm: 8 }, /wider than the bolt/], [{ keyMm: 12 }, /too wide/], [{ keyDeepMm: 9 }, /deeper than the head/], [{ threadMm: 30 }, /as long as the bolt/]] as [Partial<BoltPart>, RegExp][]) expect(validateMechanical({ ...b, ...patch })).toMatch(words);
    expect(validateMechanical({ ...boltOf('M8', 'flat'), lengthMm: 5 })).toMatch(/longer than its head/);
    expect(validateMechanical({ ...nutOf('M8', 'hex'), acrossMm: 8.5 })).toMatch(/wider than its thread/);
    expect(validateMechanical({ ...washerOf('M8'), outerMm: 9 })).toMatch(/wider than its hole/);
    for (const bad of [null, {}, { ...b, size: 'M7' }, { ...b, size: 'M5' }, { ...b, head: 'round' }, { ...b, type: 'gear9' }]) expect(validateMechanical(bad)).toBe('A mechanical part is invalid.');
  });
  it('a nut for a bolt of numbers of its own has its thread', () => {
    const own: BoltPart = { ...boltOf('M8', 'hex'), size: null, wideMm: 14, pitchMm: 3, headMm: 22 }, n = nutFor(own);
    expect(n).toMatchObject({ size: null, wideMm: 14, pitchMm: 3 });
    expect(validateMechanical(n)).toBeNull();
  });
});

describe('a mechanical part in a design', () => {
  it('is named by what it is, follows its size unless it was named by hand, one step back each', () => {
    const s = new DocumentStore(createProject()), id = commands.addMechanical(s, { part: boltOf('M8', 'hex'), transform: at }), n = (): MechanicalNode => s.project.nodes[id] as MechanicalNode;
    expect(n().name).toBe('Bolt M8 × 20');
    commands.updateMechanical(s, id, boltOf('M10', 'hex', { lengthMm: 30 }));
    expect(n()).toMatchObject({ name: 'Bolt M10 × 30', part: { wideMm: 10, pitchMm: 1.5 } });
    s.undo();
    expect(n().name).toBe('Bolt M8 × 20');
    commands.rename(s, id, 'For the lid');
    commands.updateMechanical(s, id, boltOf('M6', 'hex'));
    expect(n().name).toBe('For the lid');
    expect(() => commands.updateMechanical(s, id, { ...boltOf('M8', 'hex'), lengthMm: 900 })).toThrow(/length/);
  });
  it('is saved as schema 33 and opened the same; a damaged one is refused; a design without one is written as before', () => {
    const s = new DocumentStore(createProject()), plain = JSON.parse(serializeProject(s.project)).schemaVersion as number, ids = [boltOf('M8', 'flat'), nutOf('M6', 'thumb'), washerOf('M3')].map((part) => commands.addMechanical(s, { part, transform: at })), text = serializeProject(s.project);
    expect(plain).toBeLessThan(32);
    expect(JSON.parse(text).schemaVersion).toBe(33);
    const back = parseProject(text);
    for (const id of ids) expect(back.nodes[id]).toEqual(s.project.nodes[id]);
    expect(() => parseProject(text.replace('"M6"', '"M66"'))).toThrow();
  });
  it('any bolt and any nut that are allowed for a thread hold on to each other, whatever room each has', () => {
    for (const [wideMm, pitchMm] of [[6, 1], [8, 1.25], [8, 1], [7, 0.5], [30, 3.5]] as const) {
      const bolt = (roomMm: number): BoltPart => ({ ...boltOf('M8', 'none'), size: null, wideMm, pitchMm, roomMm }), nut = (roomMm: number): NutPart => ({ ...nutOf('M8', 'hex'), size: null, wideMm, pitchMm, acrossMm: 2 * wideMm, roomMm });
      const rooms = Array.from({ length: 51 }, (_, i) => i / 100), b = rooms.filter((r) => !validateMechanical(bolt(r))), n = rooms.filter((r) => !validateMechanical(nut(r)));
      expect(b.length).toBeGreaterThan(1);
      for (const x of b) for (const y of n) expect(threadHolds(wideMm, pitchMm, x, y), `${wideMm} ${pitchMm} ${x} ${y}`).toBe(true);
      if (b.length < rooms.length) expect(validateMechanical(bolt(b[b.length - 1]! + 0.02))).toMatch(new RegExp(`at most ${b[b.length - 1]} mm`));
    }
  });
});
