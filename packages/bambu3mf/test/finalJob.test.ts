/** What is laid, checked, shown and saved is one job: the parts with their supports, feet, brims, posts and purge pieces. Found by the review of 27 December 2026. */
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { makeSetup, plateGeometry, printerById, slotFor } from '@charm-studio/catalog';
import { defaultPrintingSettings } from '@charm-studio/document';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { buildBambuProject, buildFigureProject, loadLists, planFigure, TOWER_RESERVE_MM, type BambuExportInput, type FigureInput, type FigurePart } from '../src';
import { headRoom } from '../src/order';

const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 4).map((c) => slotFor(basic, c));
const SIDES = [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
const box = ([a, b, c]: number[], [u, v, w]: number[]) => ({ positions: [a, b, c, u, b, c, u, v, c, a, v, c, a, b, w, u, b, w, u, v, w, a, v, w] as number[], indices: [...SIDES] });
/** Two colours in every layer. */
const TWO = [0, 0, 0, 0, 2, 2, 0, 0, 0, 0, 0, 0];
const block = (name: string, size: number[], more: Partial<FigurePart> = {}): FigurePart => ({ name, filament: 1, support: false, ...box([0, 0, 0], size), ...more });
const make = (parts: FigurePart[], more: Partial<FigureInput> = {}) => buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts, ...more });

interface Saved { name: string; plate: number; lo: number[]; hi: number[]; profile: number[] | null }
/** Each object of the file with all that is printed in it, where it lies on its plate. */
function objectsOf(bytes: Uint8Array): Saved[] {
  const z = unzipSync(bytes), text = (f: string): string => strFromU8(z[f] ?? new Uint8Array()), main = text('3D/3dmodel.model'), config = text('Metadata/model_settings.config'), lists = new Map(text('Metadata/layer_heights_profile.txt').split('\n').filter(Boolean).map((l) => { const [id, list] = l.split('|'); return [Number(/\d+/.exec(id!)![0]), list!.split(';').map(Number)] as const; }));
  const plates = config.split('<plate>').slice(1).map((p) => [...p.matchAll(/key="object_id" value="(\d+)"/g)].map((m) => m[1]!));
  return [...main.matchAll(/<item objectid="(\d+)"[^>]*transform="([^"]+)"/g)].map(([, id, at], n) => {
    const by = at!.split(' ').slice(9).map(Number), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], object = new RegExp(`<object id="${id}"[\\s\\S]*?</object>`).exec(main)![0];
    for (const c of object.matchAll(/p:path="\/([^"]+)" objectid="(\d+)"[^>]*?(?:transform="([^"]+)")?\s*\/>/g)) {
      const own = c[3]?.split(' ').slice(9).map(Number) ?? [0, 0, 0], mesh = new RegExp(`<object id="${c[2]}"[\\s\\S]*?</object>`).exec(text(c[1]!))![0];
      for (const v of mesh.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)) for (let k = 0; k < 3; k++) { const q = Number(v[k + 1]) + own[k]! + by[k]!; lo[k] = Math.min(lo[k]!, q); hi[k] = Math.max(hi[k]!, q); }
    }
    return { name: new RegExp(`<object id="${id}">[\\s\\S]*?key="name" value="([^"]*)"`).exec(config)![1]!, plate: plates.findIndex((p) => p.includes(id!)), lo, hi, profile: lists.get(n + 1) ?? null };
  });
}
/** A wall with a roof: its slopes get thin layers, so that the last one does not end with the part. */
const house = (name: string, high: number): FigurePart => ({ name, filament: 1, support: false, paint: [0, 0, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], own: { thin_post: '1' },
  positions: [0, 0, 0, 8, 0, 0, 8, 8, 0, 0, 8, 0, 0, 0, high - 3, 8, 0, high - 3, 8, 8, high - 3, 0, 8, high - 3, 0, 4, high, 8, 4, high], indices: [0, 3, 2, 0, 2, 1, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7, 4, 5, 9, 4, 9, 8, 6, 7, 8, 6, 8, 9, 5, 6, 9, 7, 4, 8] });
const good = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => { if (!r.ok) throw new Error((r as unknown as { issues: { message: string }[] }).issues.map((i) => i.message).join('; ')); return r as Extract<T, { ok: true }>; };

describe('one job for laying, checking and saving', () => {
  // 1
  it.each([['N2S', 25], ['N6', 32.8], ['N6', 133]])('leaves the print head of the %s its room above posts too, at %s mm', (printerId, high) => {
    const r = good(make(['A', 'B'].map((n) => house(n, high)), { printerId, inTurn: true, noPiece: true, own: { follow_layers: '1' } })), all = objectsOf(r.bytes);
    expect(all).toHaveLength(2);
    expect(Math.max(...all.map((o) => o.hi[2]! - o.lo[2]!))).toBeGreaterThan(high);
    const room = headRoom(bambuPresets, printerId === 'N2S' ? 'Bambu Lab A1 0.4 nozzle' : 'Bambu Lab X2D 0.4 nozzle'), [a, b] = all.map((o) => ({ ...o, h: o.hi[2]! - o.lo[2]! }));
    if (a!.plate !== b!.plate) return;
    // The rod passes over what lies in the same row, the lid over all of the plate.
    expect(a!.h > room.underLidMm && b!.h > room.underLidMm).toBe(false);
    if (a!.lo[1]! < b!.hi[1]! && b!.lo[1]! < a!.hi[1]!) expect(a!.h > room.underRodMm && b!.h > room.underRodMm).toBe(false);
  });
  // 5
  it('keeps the prime tower off support, joined feet and their brims', () => {
    // The part itself is small and in front; its support reaches to where Bambu Studio likes to put the tower.
    const p = block('A', [40, 40, 20], { paint: TWO, with: [{ name: 'Own support', mesh: box([45, 60, 0], [140, 190, 3]), filament: 1, settings: {} }], own: { brim_type: 'outer_only', brim_width: '5' } }), r = good(make([p])), [o] = objectsOf(r.bytes);
    const cfg = JSON.parse(strFromU8(unzipSync(r.bytes)['Metadata/project_settings.config']!)) as Record<string, string[]>, x = Number(cfg.wipe_tower_x![0]), y = Number(cfg.wipe_tower_y![0]), brim = 5;
    expect(o!.hi[1]! - o!.lo[1]!).toBeCloseTo(190, 3);
    expect(x >= o!.hi[0]! + brim || x + TOWER_RESERVE_MM <= o!.lo[0]! - brim || y >= o!.hi[1]! + brim || y + TOWER_RESERVE_MM <= o!.lo[1]! - brim).toBe(true);
  });
  // 6
  it('has a list of layers that rises and ends where the object ends, with a post and without', () => {
    const r = good(make([block('With', [8, 8, 25.13], { own: { thin_post: '1' } }), block('Plain', [20, 20, 25.13]), block('Flat', [20, 20, 0.12])], { own: { follow_layers: '1' } })), all = objectsOf(r.bytes);
    expect(all).toHaveLength(3);
    expect(all.find((o) => o.name === 'With')!.hi[2]!).toBeGreaterThan(25.13);
    for (const { name, profile, lo, hi } of all) {
      if (name === 'Flat' && !profile) continue;
      const heights = profile!.filter((_, i) => i % 2 === 0);
      expect(heights.every((z, i) => !i || z >= heights[i - 1]!)).toBe(true);
      expect(heights.at(-1)).toBeCloseTo(hi[2]! - lo[2]!, 4);
    }
  });
  // 2
  it('does not save what reaches over the edge of its plate', () => {
    const inp = (x: number, side: number): BambuExportInput => {
      const geometry = plateGeometry(printerById(cat, 'N2S')!, { width: 256, depth: 256, height: 256 }, 0.2), planned = planFigure(cat, 'N2S', {}, [{ id: 'a', name: 'A', role: 'part', heightMm: 20, regions: [], note: null }], [{}]);
      if (!planned.ok) throw new Error(planned.error);
      return { catalog: cat, presets: bambuPresets, plan: planned.plan, geometry, plateOf: new Map([['a', 0]]), meshes: new Map([['a', box([x, 0, 0], [x + 20, 20, 20])]]), extra: new Map([['a', [{ name: 'Own support', mesh: box([side, 0, 0], [side + 10, 20, 5]), filament: 1, settings: {} }]]]),
        project: { name: '', rootIds: ['a'], nodes: { a: { name: 'A', filamentId: 'f' } }, printing: { ...defaultPrintingSettings(), printer: makeSetup(printerById(cat, 'N2S')!, 0.4), filaments: [{ ...filaments[0]!, id: 'f' }], plates: [{ id: 'p', name: 'Plate 1' }] } } };
    };
    expect(buildBambuProject(inp(0, 30)).ok).toBe(true);
    for (const r of [buildBambuProject(inp(120, 90)), buildBambuProject(inp(90, 125))]) expect(r).toMatchObject({ ok: false, issues: [{ severity: 'error', message: expect.stringContaining('over the edge of plate 1') as string }] });
  });
  // 4
  it('says for which plates a filament is in the AMS and for which it hangs outside', () => {
    expect(loadLists([{ filaments: [1], outside: null }, { filaments: [1, 2], outside: 1 }], 4)).toEqual([{ plates: [0, 1], rows: [{ filament: 1, slot: 1, on: [0] }, { filament: 2, slot: 2 }, { filament: 1, slot: null, on: [1] }] }]);
  });
  it('counts on the support of Bambu Studio for what leans, unless a part has none', () => {
    const lean = block('Lean', [12, 12, 10]), arm = box([0, 0, 9], [40, 12, 20]), n = lean.positions.length / 3, whole = { ...lean, positions: [...Array.from(lean.positions), ...arm.positions], indices: [...Array.from(lean.indices), ...arm.indices.map((i) => i + n)] };
    const { support: _, ...held } = whole, need = (p: FigurePart) => good(make([p], { layoutOnly: true })).holds![0]!.need;
    expect([need(held), need(whole)]).toEqual(['ok', 'foot']);
  });
});
