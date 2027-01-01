import { wholeOf } from '../src/order';
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { makeSetup, plateGeometry, printerById, slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { splitterDefaults } from '@charm-studio/defaults';
import { defaultPrintingSettings } from '@charm-studio/document';
import { planPrint, type StrategyKind } from '@charm-studio/printopt';
import { buildBambuProject, buildOrderedProject, purgePiece, type PartMesh, type PrintOrder } from '../src';

const R = splitterDefaults.purge, T = [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
/** A straight block, with its right half in filament 3 when painted. */
function block(x: number, size: number, tall: number, painted: boolean): PartMesh {
  const box = (a: number, b: number) => [a, 0, 0, b, 0, 0, b, size, 0, a, size, 0, a, 0, tall, b, 0, tall, b, size, tall, a, size, tall];
  return painted ? { positions: [...box(x, x + size / 2), ...box(x + size / 2, x + size)], indices: [...T, ...T.map((v) => v + 8)], paint: [...Array<number>(12).fill(0), ...Array<number>(12).fill(3)] } : { positions: box(x, x + size), indices: T };
}
function job(kind: StrategyKind, big = 20) {
  const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 3).map((c, i) => ({ ...slotFor(basic, c), id: `f${i + 1}` })), model = printerById(cat, 'N2S')!, printer = makeSetup(model, 0.4);
  const meshes = new Map([['a', block(-60, big, 30, true)], ['b', block(0, 20, 12, true)], ['c', block(40, 10, 10, false)], ['d', block(60, 10, 10, false)]]), ids = [...meshes.keys()], tall = (id: string) => ({ a: 30, b: 12 })[id] ?? 10;
  const plan = planPrint(cat, printer, ids.map((id) => ({ id, name: id, role: 'part' as const, heightMm: tall(id), regions: [{ kind: 'structural' as const, cls: 'structural' as const, minZ: 0, maxZ: tall(id) }], note: null })), kind);
  if (!plan.ok) throw new Error(plan.error);
  const project = { name: 'Design', rootIds: ids, nodes: Object.fromEntries(ids.map((id) => [id, { name: `Part ${id}`, filamentId: id === 'd' ? 'f2' : 'f1' }])), printing: { ...defaultPrintingSettings(), printer, filaments, plates: [{ id: 'p', name: 'Mine' }] } };
  return { project, catalog: cat, presets, plan: plan.plan, geometry: plateGeometry(model, { width: 256, depth: 256, height: 256 }, 0.2), plateOf: new Map(ids.map((id) => [id, 0])), meshes };
}
const save = (order: PrintOrder, kind: StrategyKind = 'balanced', big?: number) => buildOrderedProject(job(kind, big), order);
const read = (bytes: Uint8Array) => {
  const cfg = strFromU8(unzipSync(bytes)['Metadata/model_settings.config']!);
  return [...cfg.matchAll(/<plate>[\s\S]*?<\/plate>/g)].map(([p]) => ({ order: /key="print_sequence" value="([^"]+)"/.exec(p)?.[1], parts: [...p.matchAll(/key="object_id" value="(\d+)"/g)].map(([, id]) => { const o = new RegExp(`<object id="${id}">([\\s\\S]*?)</object>`).exec(cfg)![1]!; return `${/key="name" value="Part (.)"/.exec(o)![1]}${o.includes('"Purge piece"') ? '+' : ''}`; }).sort() }));
};

/** A box on the plate with a square hole of 3 mm, 5 mm deep, in the middle of its top. */
function withHole(x0: number, y0: number, x1: number, y1: number, top: number): PartMesh {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, ring = (ax: number, ay: number, bx: number, by: number, z: number) => [ax, ay, z, bx, ay, z, bx, by, z, ax, by, z], h = 1.5;
  const positions = [...ring(x0, y0, x1, y1, 0), ...ring(x0, y0, x1, y1, top), ...ring(cx - h, cy - h, cx + h, cy + h, top), ...ring(cx - h, cy - h, cx + h, cy + h, top - 5)], indices = [0, 2, 1, 0, 3, 2, 12, 13, 14, 12, 14, 15];
  for (const a of [0, 4, 8]) for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; indices.push(a + k, a + n, a + 4 + n, a + k, a + 4 + n, a + 4 + k); }
  return { positions, indices };
}

describe('the print order of the parts of a design', () => {
  it('names the missing limit before printing by object', () => {
    const input = job('balanced'), name = input.plan.machinePreset.name;
    const machine = { ...presets.machine, [name]: { ...presets.machine[name], extruder_clearance_height_to_rod: '' } };
    const r = buildOrderedProject({ ...input, presets: { ...presets, machine } }, { inTurn: true });
    expect(r.issues[0]?.message).toBe('Bambu Studio does not say how much room the head of the Bambu Lab A1 needs. Print layer by layer instead.');
  });
  it('prints painted parts one after another with a purge piece, and the others by color', () => {
    const r = save({ inTurn: true });
    if (!r.ok) throw new Error(r.issues[0]!.message);
    expect(r.turns).toMatchObject({ plates: 1, pieces: 2 });
    expect(read(r.bytes).sort((a, b) => (a.parts[0]! < b.parts[0]! ? -1 : 1))).toEqual([{ order: 'by object', parts: ['a+', 'b+'] }, { order: 'by layer', parts: ['c'] }, { order: 'by layer', parts: ['d'] }]);
    const small = save({ inTurn: true, purgeMm3: R.sizes.small });
    expect(small.ok && small.turns.purgeMm3).toBeLessThan(r.turns.purgeMm3 / 2);
  });
  it('gives each painted part a plate', () => {
    const r = save({ alone: true });
    if (!r.ok) throw new Error(r.issues[0]!.message);
    expect(read(r.bytes).map((p) => p.parts.join()).sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(r.turns.pieces).toBe(0);
  });
  it('tells where the parts will lie as the file has them, without writing it', () => {
    for (const order of [{ inTurn: true as const }, { alone: true as const }]) {
      const r = save(order), look = buildOrderedProject({ ...job('balanced'), layoutOnly: true }, order);
      if (!r.ok || !look.ok) throw new Error('not saved');
      expect(look.bytes).toHaveLength(0);
      const cfg = strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!), plates = [...cfg.matchAll(/<plate>[\s\S]*?<\/plate>/g)].map(([p]) => [...p.matchAll(/key="object_id" value="(\d+)"/g)].map(([, id]) => new RegExp(`<object id="${id}">\\s*<metadata key="name" value="Part ([^"]+)"`).exec(cfg)?.[1]));
      expect(look.places!.map((p) => p.plate)).toEqual(['a', 'b', 'c', 'd'].map((n) => plates.findIndex((l) => l.includes(n))));
      // Every part whole on its plate.
      [...job('balanced').meshes.values()].forEach((m, i) => { for (let k = 0; k < m.positions.length; k += 3) for (const a of [0, 1]) expect(Math.abs(m.positions[k + a]! + look.places![i]!.by[a]!)).toBeLessThanOrEqual(128); });
    }
  });
  it('says which part has no room', () => {
    const r = save({ inTurn: true }, 'balanced', 240);
    expect(r).toMatchObject({ ok: false, issues: [{ message: '"Part a" does not fit on the plate of the Bambu Lab A1 together with the purge piece. Choose another print order, or make it smaller.' }] });
  });
  it('moves a purge piece where it is asked to, and no nearer than where it is still printed first', () => {
    const look = (pieceAt?: PrintOrder['pieceAt']) => { const r = buildOrderedProject({ ...job('balanced'), layoutOnly: true }, { inTurn: true, ...(pieceAt && { pieceAt }) }); if (!r.ok) throw new Error(r.issues[0]!.message); return r; };
    const usual = look(), b = usual.blocks!.find((q) => q.part === 0)!, from = b.from;
    expect(usual.headMm).toBeGreaterThan(0);
    expect(b).toMatchObject({ changes: expect.any(Number) });
    expect(b.mm3).toBeGreaterThan(R.volumeMm3);
    // Far to the right and behind the part.
    const wish: [number, number] = [b.zones.rightX - from[0] + 7, b.zones.besideY - from[1] + 4], moved = look({ a: wish }).blocks!.find((q) => q.part === 0)!;
    expect(moved.at[0] - moved.from[0]).toBeCloseTo(wish[0], 4);
    expect(moved.at[1] - moved.from[1]).toBeCloseTo(wish[1], 4);
    // That is too near the other part for the print head, so the two are laid anew: beside each other, with its room between them.
    const spans = (r: typeof usual) => [0, 1].map((i) => { const q = r.blocks!.find((v) => v.part === i)!; return [Math.min(q.from[0], q.at[0]), Math.max(q.from[0] + 20, q.at[0] + q.size[0])] as const; }).sort((x, y) => x[0] - y[0]);
    const [left, right] = spans(look({ a: wish }));
    expect(right![0] - left![1]).toBeGreaterThan(usual.headMm! - 1);
    // A little further back there is room: no part moves.
    const near: [number, number] = [b.at[0] - from[0], b.at[1] - from[1] + 4], back = look({ a: near });
    expect(back.places).toEqual(usual.places);
    expect(back.blocks!.find((q) => q.part === 0)!.at[1]).toBeCloseTo(b.at[1] + 4, 4);
    // In the middle of the part it cannot stand.
    const pushed = look({ a: [5, 5] }).blocks!.find((q) => q.part === 0)!, z = pushed.zones, [x, y] = pushed.at;
    expect(y >= z.behindY - 1e-6 || (y >= z.besideY - 1e-6 && (x <= z.leftX + 1e-6 || x >= z.rightX - 1e-6))).toBe(true);
  });
  it('leaves the purge pieces out when they were taken away', () => {
    const r = save({ inTurn: true, noPiece: true });
    if (!r.ok) throw new Error(r.issues[0]!.message);
    expect(r.turns).toMatchObject({ plates: 1, pieces: 0, purgeMm3: 0 });
    expect(read(r.bytes).find((p) => p.order === 'by object')!.parts).toEqual(['a', 'b']);
  });
  it('says about how long each order takes: together changes least often, and one color each never', () => {
    const cost = (order: PrintOrder) => { const r = buildOrderedProject({ ...job('balanced'), estimate: true }, order); if (!r.ok) throw new Error(r.issues[0]!.message); return r.estimate!.reduce((n, e) => ({ seconds: n.seconds + e.seconds, grams: n.grams + e.grams, bin: n.bin + e.binGrams, changes: n.changes + e.changes }), { seconds: 0, grams: 0, bin: 0, changes: 0 }); };
    const all = cost({}), turns = cost({ inTurn: true }), bare = cost({ inTurn: true, noPiece: true }), small = cost({ inTurn: true, purgeMm3: R.sizes.small });
    // 30 mm and 12 mm high in two colours, 0.2 mm layers: one change a layer of each, or one a height.
    expect(all.changes).toBeGreaterThan(130);
    expect(all.changes).toBeLessThan(160);
    expect(turns.changes).toBeGreaterThan(all.changes + 40);
    expect(bare.changes).toBe(turns.changes);
    expect(bare.grams).toBeLessThan(small.grams);
    expect(small.grams).toBeLessThan(turns.grams);
    for (const c of [all, turns, bare, small]) { expect(c.bin).toBeLessThan(c.grams); expect(c.seconds).toBeGreaterThan(c.changes * 40); }
  });
  it('takes the solid plastic round threads along, together and one after another', () => {
    const j = { ...job('balanced'), estimate: true }, m = j.meshes.get('a')!, p = Array.from(m.positions), side = (k: number): [number, number] => { const v = p.filter((_, i) => i % 3 === k); return [Math.min(...v), Math.max(...v)]; }, [x0, x1] = side(0), [y0, y1] = side(1), top = side(2)[1];
    // The part has no hole there: a zone without one is left out, wherever the part is laid.
    const zones = new Map([['a', [{ at: [(x0 + x1) / 2, (y0 + y1) / 2, top] as [number, number, number], n: [0, 0, 1] as [number, number, number], holeMm: 4, wideMm: 9, depthMm: 5 }]]]);
    for (const order of [{}, { inTurn: true }]) { const r = buildOrderedProject({ ...j, zones }, order); expect(r.ok && r.summary.solid).toBeUndefined(); }
    // A square hole in the top does as well as a round one.
    const holed = withHole(x0, y0, x1, y1, top), with_ = new Map([...j.meshes, ['a', holed] as const]);
    for (const order of [{}, { inTurn: true }]) { const r = buildOrderedProject({ ...j, zones, meshes: with_ }, order); expect(r.ok && r.summary.solid).toBe(1); }
    const r = buildBambuProject({ ...j, zones, meshes: with_ });
    expect(r.ok && r.summary.solid).toBe(1);
  });
  it('leaves the design and what is saved without an order as they are', () => {
    const j = job('balanced'), before = JSON.stringify(j.project), at = [...j.meshes.get('a')!.positions as number[]];
    buildOrderedProject(j, { inTurn: true });
    expect(JSON.stringify(j.project)).toBe(before);
    expect(j.meshes.get('a')!.positions).toEqual(at);
    const r = buildBambuProject({ ...j, plateOf: new Map([['c', 0]]), meshes: new Map([['c', j.meshes.get('c')!]]) });
    expect(r.ok && r.summary.plates[0]!.name).toBe('Mine');
  });
});

describe('a purge piece for layers that are not all the same', () => {
  it('has its borders on those layers, and enough plastic on the thinnest', () => {
    const tops = [0.2, ...Array.from({ length: 100 }, (_, k) => 0.2 + (k + 1) * 0.08)], m = block(0, 20, 8.2, true), q = purgePiece({ ...m, filament: 1 }, tops, R)!;
    for (const e of q.parts) {
      const p = Array.from(e.mesh.positions), z = p.filter((_, i) => i % 3 === 2);
      for (const v of [Math.min(...z), Math.max(...z)]) expect(v === 0 || tops.some((t) => Math.abs(t - v) < 1e-9)).toBe(true);
      if (e.settings === R.full) expect((Math.max(...p.filter((_, i) => i % 3 === 0)) - Math.min(...p.filter((_, i) => i % 3 === 0))) * R.deepMm * 0.08).toBeGreaterThanOrEqual(R.volumeMm3 - 1e-6);
    }
  });
  it('takes the change after the last layer with several filaments, at every layer height', () => {
    for (let h = 8; h <= 28; h++) for (const end of [0.3, 1, 3.1]) {
      const layer = h / 100, height = 20, tops = [0.2];
      while (tops.at(-1)! + layer / 2 <= height) tops.push(tops.at(-1)! + layer);
      // Filament 3 ends `end` mm below the top.
      const low = block(0, 20, height - end, true), high = block(0, 20, height, false), n = low.positions.length / 3;
      const m = { positions: [...Array.from(low.positions).slice(24), ...Array.from(high.positions).map((v, i) => (i % 3 === 0 ? v / 2 : v))], indices: [...T, ...T.map((v) => v + n / 2)], paint: [...Array<number>(12).fill(3), ...Array<number>(12).fill(0)], filament: 1 }, q = purgePiece(m, tops, R)!;
      const at = (z: number) => new Set(q.parts.filter((e) => { const p = Array.from(e.mesh.positions).filter((_, i) => i % 3 === 2); return e.settings === R.full && Math.min(...p) < z && Math.max(...p) > z; }).map((e) => e.filament));
      const middle = tops.map((z, k) => (z + (tops[k - 1] ?? 0)) / 2), last = middle.map((z) => at(z).has(3)).lastIndexOf(true);
      expect(middle[last]).toBeGreaterThan(height - end - layer);
      if (last + 1 < tops.length) expect([...at(middle[last + 1]!)], `${layer} mm layers, ${end} mm`).toEqual([1]);
      else expect([...at(middle[last]!)].sort()).toEqual([1, 3]);
    }
  });
  it('is the same for equal layers given as one height or one by one', () => {
    const m = { ...block(0, 20, 8, true), filament: 1 }, one = purgePiece(m, 0.2, R)!, list = purgePiece(m, Array.from({ length: 40 }, (_, k) => (k + 1) * 0.2), R)!;
    expect(list.parts.map((p) => p.filament)).toEqual(one.parts.map((p) => p.filament));
    expect(list.topMm).toBeCloseTo(one.topMm);
    expect(list.x1 - list.x0).toBeCloseTo(one.x1 - one.x0);
  });
});

it('keeps paint and base colors on both joined shapes', () => {
  const all = wholeOf({ ...block(0, 4, 5, true), filament: 1, with: [
    { name: '', settings: {}, mesh: block(6, 4, 5, true), filament: 2 },
  ] });
  expect(Array.from(all.paint!)).toEqual([1, 3, 2, 3].flatMap((f) => Array<number>(12).fill(f)));
});
