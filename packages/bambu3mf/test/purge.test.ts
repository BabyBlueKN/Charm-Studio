import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { slotFor } from '@charm-studio/catalog';
import { splitterDefaults } from '@charm-studio/defaults';
import { buildFigureProject, inTurns, longestStep, purgePiece, type FigurePart, type Mesh } from '../src';

const R = splitterDefaults.purge, LAYER = 0.2;
type Box = [number, number, number, number, number, number];
/** Straight boxes as one part; `paint` gives the filament of each box, and `inside` turns a box into a room. */
function part(boxes: { at: Box; filament?: number; inside?: boolean }[]): Mesh & { filament: number; paint: number[] } {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [];
  for (const { at: [x, y, z, X, Y, Z], filament = 0, inside } of boxes) {
    const n = positions.length / 3, t = [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
    positions.push(x, y, z, X, y, z, X, Y, z, x, Y, z, x, y, Z, X, y, Z, X, Y, Z, x, Y, Z);
    for (let i = 0; i < t.length; i += 3) indices.push(...(inside ? [t[i]!, t[i + 2]!, t[i + 1]!] : [t[i]!, t[i + 1]!, t[i + 2]!]).map((v) => v + n));
    paint.push(...Array<number>(12).fill(filament));
  }
  return { positions, indices, paint, filament: 1 };
}
const zOf = (m: Mesh): [number, number] => { const z = Array.from(m.positions).filter((_, i) => i % 3 === 2); return [Math.min(...z), Math.max(...z)]; };
const areaOf = (m: Mesh): number => { const p = Array.from(m.positions), k = (a: number): number => { const v = p.filter((_, i) => i % 3 === a); return Math.max(...v) - Math.min(...v); }; return k(0) * k(1); };

describe('the longest step between areas joined nearest first', () => {
  it('joins ends only, so a row of three takes its two gaps', () => {
    expect(longestStep([[0, 0]])).toBe(0);
    expect(longestStep([[0, 0], [4, 0], [10, 0]])).toBe(6);
    // The middle one has both its ends taken, so the last one is joined to a far end.
    expect(longestStep([[0, 0], [1, 0], [-1, 0], [0, 5]])).toBeCloseTo(Math.hypot(1, 5));
  });
});

describe('a purge piece', () => {
  const legs = part([{ at: [0, 0, 0, 8, 10, 20] }, { at: [30, 0, 0, 38, 10, 20], filament: 2 }]);
  it('is not made for a part in one colour', () => expect(purgePiece(part([{ at: [0, 0, 0, 8, 10, 20] }]), LAYER, R)).toBeNull());
  it('stands further from the part than the part\'s own areas are from each other, and further back', () => {
    const q = purgePiece(legs, LAYER, R)!;
    const gap = Math.max(-q.x1, q.x0 - 38, q.y0 - 10);
    expect(gap + R.foot.wideMm).toBeGreaterThanOrEqual(30 + R.beyondMm - 1e-9);
    expect(q.y1).toBeGreaterThan(10);
    // One area needs no such distance.
    const block = part([{ at: [0, 0, 0, 16, 10, 20] }]), one = purgePiece({ ...block, paint: block.paint.map((_, i) => (i > 5 ? 2 : 0)) }, LAYER, R)!;
    expect(Math.max(-one.x1, one.x0 - 16, one.y0 - 10)).toBeLessThan(6);
  });
  it('does not count the room inside a part as an area', () => {
    const ring = part([{ at: [0, 0, 0, 40, 40, 20] }, { at: [2, 2, -1, 38, 38, 21], filament: 2, inside: true }]), q = purgePiece({ ...ring, positions: Array.from(ring.positions) }, LAYER, R)!;
    expect(Math.max(-q.x1, q.x0 - 40, q.y0 - 40)).toBeLessThan(6);
  });
  it('reaches as high as the last change, with enough of each filament on every layer, and none the part does not use there', () => {
    // Filament 3 only from 12 to 14 mm; above 16 mm all is filament 1.
    const p = part([{ at: [0, 0, 0, 20, 20, 30] }, { at: [20, 0, 0, 24, 20, 16], filament: 2 }, { at: [-4, 0, 12, 0, 20, 14], filament: 3 }]), q = purgePiece(p, LAYER, R)!;
    expect(q.topMm).toBeGreaterThanOrEqual(16);
    expect(q.topMm).toBeLessThan(16.8);
    for (let z = 0.1; z < q.topMm; z += LAYER) {
      const here = q.parts.filter((e) => { const [a, b] = zOf(e.mesh); return z > a && z < b; }), full = here.filter((e) => e.settings === R.full);
      expect(new Set(here.map((e) => e.filament)).has(3)).toBe(z > 12 - 2 * LAYER && z < 14 + LAYER);
      // Above the last layer with two filaments only the first goes on.
      for (const f of z < q.topMm - LAYER ? [1, 2] : [1]) expect(full.filter((e) => e.filament === f).reduce((n, e) => n + areaOf(e.mesh), 0) * LAYER).toBeGreaterThanOrEqual(R.volumeMm3 - 1e-6);
      expect(here.length).toBeGreaterThan(0);
    }
  });
  it('is wide enough to stand when it is tall', () => {
    const q = purgePiece(part([{ at: [0, 0, 0, 20, 20, 120] }, { at: [20, 0, 0, 24, 20, 120], filament: 2 }]), LAYER, { ...R, volumeMm3: 5 })!;
    expect(q.x1 - q.x0).toBeGreaterThanOrEqual(120 / R.slender);
  });
});

describe('plates printed one part after another', () => {
  const room = { aroundMm: 60, underRodMm: 25, underLidMm: 130 };
  const lay = (parts: { id: string; w: number; d: number; h: number }[]) => inTurns(parts, 250, 250, room);
  it('leaves the head its room, and puts only one tall part in a row, to be printed last', () => {
    const parts = [{ id: 'tall a', w: 50, d: 40, h: 60 }, { id: 'tall b', w: 50, d: 40, h: 60 }, { id: 'low a', w: 50, d: 30, h: 20 }, { id: 'low b', w: 40, d: 30, h: 20 }], at = lay(parts)!, of = (id: string) => parts.find((p) => p.id === id)!;
    expect(at.map((a) => a.id).sort()).toEqual(parts.map((p) => p.id).sort());
    at.forEach((a, i) => at.slice(i + 1).forEach((b) => {
      if (a.plate !== b.plate) return;
      const [p, q] = [of(a.id), of(b.id)], dx = Math.max(a.x - b.x - q.w, b.x - a.x - p.w), dy = Math.max(a.y - b.y - q.d, b.y - a.y - p.d);
      expect(Math.max(dx, dy)).toBeGreaterThanOrEqual(60);
      // The rod passes over all of a row: what is there already must be low.
      if (dy < 60) expect(p.h).toBeLessThanOrEqual(25);
    }));
    for (const a of at) expect(a.x >= 0 && a.y >= 0 && a.x + of(a.id).w <= 250 && a.y + of(a.id).d <= 250).toBe(true);
  });
  it('prints what is higher than the lid allows last, one on a plate', () => {
    const at = lay([{ id: 'high a', w: 40, d: 40, h: 150 }, { id: 'high b', w: 40, d: 40, h: 150 }, { id: 'low', w: 40, d: 40, h: 20 }])!;
    const [a, b] = ['high a', 'high b'].map((id) => at.find((p) => p.id === id)!);
    expect(a!.plate).not.toBe(b!.plate);
    for (const h of [a!, b!]) expect(at.filter((p) => p.plate === h.plate).at(-1)).toBe(h);
  });
  it('prints low to high even across rows', () => {
    const parts = [18, 6, 12].map((h) => ({ id: String(h), w: 90, d: 30, h }));
    expect(lay(parts)!.map((p) => p.id)).toEqual(['6', '12', '18']);
  });
  it('says when a part does not fit', () => expect(lay([{ id: 'a', w: 260, d: 10, h: 10 }])).toBeNull());
});

describe('a figure printed one part after another', () => {
  const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 3).map((c) => slotFor(basic, c));
  const two = (name: string, size: number): FigurePart => ({ ...part([{ at: [5, 5, 0, 5 + size, 5 + size, 40] }, { at: [5 + size, 5, 0, 10 + size, 5 + size, 40], filament: 3 }]), name });
  const plain: FigurePart = { ...part([{ at: [0, 0, 0, 10, 10, 10] }]), name: 'Plain' };
  const make = (parts: FigurePart[], more: { inTurn?: boolean; alone?: boolean; purgeMm3?: number }) => buildFigureProject({ title: 'Figure', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts, ...more });
  const read = (bytes: Uint8Array) => { const z = unzipSync(bytes); return { z, cfg: strFromU8(z['Metadata/model_settings.config']!) }; };
  it('gives each painted part a purge piece in the same object, on a plate that is printed by object', () => {
    const r = make([plain, two('Body', 30), two('Head', 20)], { inTurn: true });
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    expect(r.turns).toMatchObject({ plates: 1, pieces: 2 });
    const { z, cfg } = read(r.bytes), plates = [...cfg.matchAll(/<plate>[\s\S]*?<\/plate>/g)].map((m) => m[0]);
    expect(plates.map((p) => /key="print_sequence" value="([^"]+)"/.exec(p)?.[1])).toEqual(['by layer', 'by object']);
    const objects = [...cfg.matchAll(/<object id="\d+">[\s\S]*?<\/object>/g)].map((m) => m[0]), pieces = objects.map((o) => o.split('value="Purge piece"').length - 1);
    expect(pieces.map((n) => n > 0)).toEqual([false, true, true]);
    // Every part of the file has a number and a mesh of its own.
    const ids = [...cfg.matchAll(/<part id="(\d+)"/g)].map((m) => m[1]!);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(z[`3D/Objects/object_${id}.model`]).toBeDefined();
    // Filament 3 is the second one that is used.
    expect(new Set([...cfg.matchAll(/value="Purge piece"\/>[\s\S]*?key="extruder" value="(\d+)"/g)].map((m) => m[1]))).toEqual(new Set(['1', '2']));
  });
  it('keeps the layers together, or gives each painted part a plate, without a piece', () => {
    for (const [more, plates] of [[{}, 2], [{ alone: true }, 3]] as const) {
      const r = make([plain, two('Body', 30), two('Head', 20)], more);
      if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
      expect(r.plates).toHaveLength(plates);
      expect(r.turns.pieces).toBe(0);
      expect(read(r.bytes).cfg).not.toContain('Purge piece');
    }
  });
  it('is one block on every layer, also above a place that is no longer used', () => {
    // Three filaments low down, the first and the third further up: the place between them must not leave a gap.
    const piece = purgePiece(part([{ at: [0, 0, 0, 8, 10, 60] }, { at: [8, 0, 0, 16, 10, 20], filament: 2 }, { at: [16, 0, 0, 24, 10, 60], filament: 3 }]), LAYER, R)!;
    for (const z of [10.1, 30.1, 50.1]) {
      const spans = piece.parts.map((p) => p.mesh.positions as ArrayLike<number>).filter((p) => p[2]! < z && p[14]! > z).map((p) => [p[0]!, p[3]!]).sort((a, b) => a[0]! - b[0]!);
      expect(spans.length).toBe(z < 20 ? 3 : 2);
      spans.slice(1).forEach((s, i) => expect(s[0]).toBeCloseTo(spans[i]![1]!, 6));
    }
  });
  it('leaves a part that is alone on its plate to the prime tower', () => {
    const r = make([two('Body', 30)], { inTurn: true });
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    expect(r.turns).toMatchObject({ plates: 0, pieces: 0, purgeMm3: 0 });
    expect(read(r.bytes).cfg).not.toContain('by object');
  });
  it('puts a part too large for its piece on a plate of its own, with room for the prime tower', () => {
    // Two far apart areas: the piece would have to stand further away than they are from each other.
    const wide: FigurePart = { ...part([{ at: [0, 0, 0, 60, 120, 40] }, { at: [180, 0, 0, 240, 120, 40], filament: 3 }]), name: 'Wide' };
    const r = make([wide, two('Body', 30), two('Head', 20)], { inTurn: true });
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    expect(r.turns).toMatchObject({ plates: 1, pieces: 2 });
    const plates = [...read(r.bytes).cfg.matchAll(/<plate>[\s\S]*?<\/plate>/g)].map((m) => [/key="print_sequence" value="([^"]+)"/.exec(m[0])?.[1], m[0].split('key="object_id"').length - 1]);
    expect(plates).toEqual([['by object', 2], ['by layer', 1]]);
  });
  it('says which part has no room for its piece', () => {
    const r = make([two('Wide', 235)], { inTurn: true });
    expect(r.ok).toBe(false);
    expect(r.issues[0]!.message).toContain('Wide does not fit on the plate of the Bambu Lab A1 together with the purge piece');
  });
});
