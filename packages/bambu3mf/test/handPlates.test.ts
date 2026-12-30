import { describe, expect, it } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { printerById, slotFor } from '@charm-studio/catalog';
import { buildFigureProject, stopsPrint, type FigurePart, type Stay } from '../src';
import { headRoom } from '../src/order';

const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 6).map((c) => slotFor(basic, c));
const room = headRoom(bambuPresets, printerById(cat, 'N2S')!.presets.find((p) => p.nozzleMm === 0.4)!.name);
const block = (name: string, [w, d, h]: [number, number, number], filament: number): FigurePart => ({
  name, filament, positions: [0, 0, 0, w, 0, 0, w, d, 0, 0, d, 0, 0, 0, h, w, 0, h, w, d, h, 0, d, h],
  indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
});
const make = (parts: readonly FigurePart[]) => { const r = buildFigureProject({ title: 'Parts', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts: [...parts], byColour: true, contactOnly: true, layoutOnly: true }); if (!r.ok) throw new Error(r.issues.map((i) => i.message).join()); return r; };
type Made = ReturnType<typeof make>;
/** The box of each part from above, from the middle of its plate, and how it is turned. */
const boxes = (parts: readonly FigurePart[], r: Made) => parts.map((p, i) => {
  const { by, spin = 0, plate } = r.places![i]!, a = (spin * Math.PI) / 180, xs: number[] = [], ys: number[] = [];
  for (let k = 0; k < p.positions.length; k += 3) { const x = p.positions[k]!, y = p.positions[k + 1]!; xs.push(x * Math.cos(a) - y * Math.sin(a) + by[0]); ys.push(x * Math.sin(a) + y * Math.cos(a) + by[1]); }
  return { plate, spin, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
});
type Box = ReturnType<typeof boxes>[number];
const gap = (a: Box, b: Box): number => Math.max(a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1);
const at = (b: Box): Stay['at'] => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, spin: b.spin });
/** As the page does it: every part has the place it has now, and some are put elsewhere. */
const after = (parts: readonly FigurePart[], was: Made, change: Readonly<Record<number, Stay>>, held: readonly number[] = []): FigurePart[] => {
  const now = boxes(parts, was);
  return parts.map((p, i) => { const b = now[i]!; return { ...p, stay: change[i] ?? (held.includes(i) ? { plate: b.plate, at: at(b)!, full: true } : { plate: b.plate, at: at(b)!, by: 'app' }) }; });
};
const spot = (b: Box): number[] => [b.plate, b.x0, b.y0, b.x1, b.y1].map((v) => Math.round(v * 1000) / 1000);
/** Two of different colours have room for the print head, and the taller of two in a row is the last. */
const clear = (list: readonly Box[], parts: readonly FigurePart[]): void => { for (const [i, a] of list.entries()) for (const [k, b] of list.entries()) if (k > i && a.plate === b.plate && parts[i]!.filament !== parts[k]!.filament) expect(gap(a, b)).toBeGreaterThanOrEqual(room.aroundMm - 1e-6); };

describe('a part of one model that is put on another plate', () => {
  // Two large ones that need a plate each, and small ones beside them.
  const large = [block('body', [120, 120, 20], 1), block('hair', [120, 120, 20], 2), block('shoe', [30, 30, 20], 3), block('bow', [20, 20, 20], 4)];
  it('stays there, and the plates that nobody touched stay as they are', () => {
    const was = make(large), now = boxes(large, was), to = 1 - now[3]!.plate, parts = after(large, was, { 3: { plate: to, by: 'plate' } }), r = make(parts), b = boxes(parts, r);
    expect(was.plates).toHaveLength(2);
    expect(b[3]!.plate).toBe(to);
    for (const i of [0, 1, 2]) if (now[i]!.plate !== to) expect(spot(b[i]!)).toEqual(spot(now[i]!));
    expect(r.clashes).toBeUndefined();
    clear(b, parts);
  });
  it('makes the smallest go to another plate where that is enough, and never itself', () => {
    const list = [block('a', [120, 240, 20], 1), block('b', [50, 110, 20], 2), block('c', [50, 120, 20], 3)], was = make(list), now = boxes(list, was);
    expect(now.map((b) => b.plate === now[0]!.plate)).toEqual([true, false, true]);
    const parts = after(list, was, { 1: { plate: now[0]!.plate, by: 'plate' } }), r = make(parts), b = boxes(parts, r);
    expect(r.clashes).toEqual([{ parts: [2, 2], why: 'left' }]);
    expect(r.clashes!.some(stopsPrint)).toBe(false);
    expect(b[1]!.plate).toBe(b[0]!.plate);
    expect(b[2]!.plate).not.toBe(b[0]!.plate);
    clear(b, parts);
    // One that is as large as the plate makes them all go.
    const wide = [...list, block('d', [230, 230, 20], 4)], all = after(wide, make(wide), { 3: { plate: 0, by: 'plate' } }), w = make(all), on = boxes(all, w);
    for (const i of [0, 1, 2]) expect(on[i]!.plate).not.toBe(on[3]!.plate);
    expect(w.clashes!.every((c) => c.why === 'left')).toBe(true);
  });
  it('packs its plate anew where it would have no room beside the others as they lie', () => {
    // In the middle of the plate: beside it there is room for nothing as large, in a corner there is.
    const list = [block('a', [100, 100, 20], 1), block('b', [40, 40, 20], 2)], parts: FigurePart[] = [{ ...list[0]!, stay: { plate: 0, at: { x: 0, y: 0, spin: 0 }, by: 'app' } }, { ...list[1]!, stay: { plate: 0, by: 'plate' } }], r = make(parts), b = boxes(parts, r);
    expect(b.map((q) => q.plate)).toEqual([0, 0]);
    expect(r.clashes).toBeUndefined();
    clear(b, parts);
    // Held, the first one does not move, and the second is told to have no room.
    const held = [{ ...parts[0]!, stay: { plate: 0, at: { x: 0, y: 0, spin: 0 }, full: true as const } }, parts[1]!], h = make(held);
    expect(spot(boxes(held, h)[0]!)).toEqual([0, -50, -50, 50, 50]);
    expect(boxes(held, h)[1]!.plate).toBe(1);
    expect(h.clashes).toEqual([{ parts: [1, 1], why: 'room' }]);
  });
  it('checks the print head again: of two tall ones in a row one goes to another plate', () => {
    // As wide as these are, they are always in one row, where the rod passes over the first.
    const high = room.underRodMm + 5, list = [block('a', [90, 90, high], 1), block('b', [90, 90, high], 2), block('c', [30, 30, 15], 3)], was = make(list), now = boxes(list, was);
    // The app gave them a plate each.
    expect(now[0]!.plate).not.toBe(now[1]!.plate);
    const parts = after(list, was, { 1: { plate: now[0]!.plate, by: 'plate' } }), r = make(parts), b = boxes(parts, r);
    expect(r.clashes).toEqual([{ parts: [0, 0], why: 'left' }]);
    expect(b[0]!.plate).not.toBe(b[1]!.plate);
    // Both put there by hand: neither leaves in silence.
    const both = after(list, was, { 0: { plate: 0, at: at(now[0]!)!, by: 'plate' }, 1: { plate: 0, by: 'plate' } });
    expect(make(both).clashes).toEqual([{ parts: [1, 1], why: 'room' }]);
  });
  it('leaves a held plate as it is, whatever is moved', () => {
    const was = make(large), now = boxes(large, was), plate = now[0]!.plate, held = [0, 1, 2, 3].filter((i) => now[i]!.plate === plate), free = [0, 1, 2, 3].find((i) => now[i]!.plate !== plate)!, parts = after(large, was, { [free]: { plate: 2, by: 'plate' } }, held), b = boxes(parts, make(parts));
    for (const i of held) expect(spot(b[i]!)).toEqual(spot(now[i]!));
  });
  it('goes round a part that was put at its very spot', () => {
    const parts: FigurePart[] = [{ ...block('a', [40, 40, 20], 1), stay: { plate: 0, at: { x: -60, y: 0, spin: 0 } } }, { ...block('b', [40, 40, 20], 2), stay: { plate: 0, at: { x: -30, y: 0, spin: 0 }, by: 'app' } }], r = make(parts), b = boxes(parts, r);
    expect(spot(b[0]!)).toEqual([0, -80, -20, -40, 20]);
    expect(b[1]!.plate).toBe(0);
    expect(r.clashes).toBeUndefined();
    clear(b, parts);
  });
  it('does not creep from one time to the next, whatever is printed with it', () => {
    // Our own rib leans on one side only, so the middle of all of it is not the middle of the part.
    const more = block('rib', [10, 8, 10], 1), list = [{ ...block('a', [30, 30, 20], 1), with: [{ name: 'rib', filament: 1, settings: {}, mesh: { positions: Array.from(more.positions, (v, k) => (k % 3 === 0 ? v + 35 : v)), indices: more.indices } }] }, block('b', [30, 30, 20], 2)] as FigurePart[];
    let r = make(list);
    const was = r.places!.map((p) => p.by);
    for (let k = 0; k < 2; k++) { const places = r.places!; r = make(list.map((p, i): FigurePart => ({ ...p, stay: { plate: places[i]!.plate, at: { x: places[i]!.mid![0], y: places[i]!.mid![1], spin: places[i]!.spin ?? 0 }, by: 'app' } }))); }
    r.places!.forEach((p, i) => [0, 1].forEach((k) => expect(p.by[k]).toBeCloseTo(was[i]![k]!, 6)));
  });
  it('gets a plate of its own', () => {
    const list = [block('a', [30, 30, 20], 1), block('b', [30, 30, 20], 2)], was = make(list), parts = after(list, was, { 1: { plate: 1, by: 'plate' } });
    expect(boxes(parts, make(parts)).map((b) => b.plate)).toEqual([0, 1]);
  });
});
