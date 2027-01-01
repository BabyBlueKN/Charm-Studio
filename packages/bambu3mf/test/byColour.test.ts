import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { printerById, slotFor } from '@charm-studio/catalog';
import { byColourDefaults, smallBrimDefaults, splitterDefaults } from '@charm-studio/defaults';
import { buildFigureProject, colourPlates, type ColourPart, type FigureInput, type FigurePart } from '../src';
import { finestOf, topsOfProfile } from '../src/shapeLayers';
import { headRoom } from '../src/order';

const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 6).map((c) => slotFor(basic, c)), named = (f: number): string => filaments[f - 1]!.colourName;
/** A block, standing at `z`, to be the first part of its colour or not. */
const block = (name: string, [w, d, h]: [number, number, number], filament: number, more: Partial<FigurePart> = {}, z = 0): FigurePart => ({
  name, filament, positions: [0, 0, 0, w, 0, 0, w, d, 0, 0, d, 0, 0, 0, h, w, 0, h, w, d, h, 0, d, h].map((v, i) => (i % 3 === 2 ? v + z : v)),
  indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7], ...more,
});
const make = (parts: FigurePart[], more: Partial<FigureInput> = {}) => { const r = buildFigureProject({ title: 'Figure', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts, byColour: true, mainNozzle: true, ...more }); if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; ')); return r; };
const objectsOf = (r: ReturnType<typeof make>) => strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!).split('<object ').slice(1).map((o) => {
  const [head, ...volumes] = o.split('<part '), get = (s: string, k: string): string | undefined => new RegExp(`key="${k}" value="([^"]*)"`).exec(s)?.[1];
  return { name: get(head!, 'name'), get: (k: string) => get(head!, k), volumes: volumes.map((v) => ({ name: get(v, 'name'), get: (k: string) => get(v, k) })) };
});
/** Of each printer: how far apart, and how high before the rod and the lid touch. */
const roomOf = (id: string) => headRoom(bambuPresets, printerById(cat, id)!.presets.find((p) => p.nozzleMm === 0.4)!.name);

describe('plates printed one color after another', () => {
  it('makes one object of all parts of a filament, and puts several colors on one plate', () => {
    const r = make([block('Hair', [40, 30, 60], 5), block('Apple', [15, 15, 15], 2), block('Band', [30, 14, 8], 5, {}, 25), block('Shoe', [20, 20, 12], 2)]), all = objectsOf(r);
    expect(r.plates).toEqual([[1, 2]]);
    // The lowest first, the tallest last.
    expect(r.summary.plates.map((p) => p.objects)).toEqual([[`All ${named(2)}`, `All ${named(5)}`]]);
    expect(all.map((o) => o.volumes.map((v) => v.name))).toEqual([['Apple', 'Shoe'], ['Hair', 'Band']]);
    expect(strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!)).toContain('key="print_sequence" value="by object"');
    // A prime tower is for plates printed layer by layer.
    expect(all.flatMap((o) => o.volumes)).toHaveLength(4);
  });
  it('puts every part of an object on the plate, whatever height it was given at', () => {
    const r = make([block('Hair', [20, 20, 30], 1), block('Band', [20, 14, 8], 1, {}, 25)], { layoutOnly: true });
    expect(r.places!.map((p) => p.by[2])).toEqual([0, -25]);
    const z = unzipSync(make([block('Hair', [20, 20, 30], 1), block('Band', [20, 14, 8], 1, {}, 25)]).bytes), lows = Object.keys(z).filter((k) => /^3D\/Objects\/.*\.model$/.test(k)).flatMap((k) => strFromU8(z[k]!).split('<object ').slice(1).map((o) => Math.min(...[...o.matchAll(/<vertex [^>]*z="([^"]+)"/g)].map((m) => Number(m[1])))));
    expect(lows).toEqual([0, 0]);
  });
  it('prints figures together: the same filament of two of them is one object', () => {
    const one = [block('Hair 1', [40, 30, 20], 1), block('Dress 1', [40, 40, 24], 2)], two = [block('Hair 2', [30, 30, 20], 1), block('Dress 2', [40, 40, 22], 2)];
    expect(objectsOf(make([...one, ...two])).map((o) => o.volumes.map((v) => v.name))).toEqual([['Hair 1', 'Hair 2'], ['Dress 1', 'Dress 2']]);
  });
  it.each(['N2S', 'N6'])('leaves the print head the room that printer %s asks for, and no more plates than needed', (printerId) => {
    const room = roomOf(printerId), parts = [block('a', [60, 40, 20], 1), block('b', [40, 40, 24], 2), block('c', [50, 30, 18], 3), block('d', [40, 40, 90], 4)], r = make(parts, { printerId, layoutOnly: true });
    expect(r.plates).toHaveLength(1);
    const box = parts.map((p, i) => { const { by, spin = 0 } = r.places![i]!, a = (spin * Math.PI) / 180, xy = Array.from({ length: 8 }, (_, k) => { const x = p.positions[3 * k]!, y = p.positions[3 * k + 1]!; return [x * Math.cos(a) - y * Math.sin(a) + by[0], x * Math.sin(a) + y * Math.cos(a) + by[1]] as const; }); return [Math.min(...xy.map((q) => q[0])), Math.min(...xy.map((q) => q[1])), Math.max(...xy.map((q) => q[0])), Math.max(...xy.map((q) => q[1]))] as const; });
    for (let i = 0; i < 4; i++) for (let k = i + 1; k < 4; k++) expect(Math.max(box[i]![0] - box[k]![2], box[k]![0] - box[i]![2], box[i]![1] - box[k]![3], box[k]![1] - box[i]![3])).toBeGreaterThanOrEqual(room.aroundMm - 1e-6);
    expect(r.headMm).toBe(room.aroundMm);
  });
  it('loads no more filaments for a plate than one AMS holds', () => {
    const r = make([1, 2, 3, 4, 5].map((f) => block(`part ${f}`, [10, 10, 10], f)));
    expect(r.plates.map((p) => p.length).sort()).toEqual([1, 4]);
    expect(Math.max(...r.plates.map((p) => p.length))).toBeLessThanOrEqual(splitterDefaults.project.amsSlots);
  });
  it('gives what stands on little a brim that touches it and no drawn-in first layer, and leaves what was chosen by hand', () => {
    const parts = [block('Glove', [5, 5, 20], 1), block('Skirt', [40, 40, 20], 2)], [glove, skirt] = objectsOf(make(parts));
    for (const [k, v] of [['brim_type', 'outer_only'], ['brim_width', String(smallBrimDefaults.mostMm)], ['brim_object_gap', '0'], ['elefant_foot_compensation', '0']]) { expect(glove!.get(k!)).toBe(v); expect(skirt!.get(k!)).toBe(k === 'brim_type' ? 'no_brim' : undefined); }
    expect(objectsOf(make([{ ...parts[0]!, own: { brim_type: 'no_brim' } }, parts[1]!]))[0]!.get('brim_type')).toBe('no_brim');
  });
  it('keeps support away from a part that needs none, inside an object that has some', () => {
    const [one] = objectsOf(make([block('Shell', [20, 20, 20], 1, { support: false }), block('Body', [30, 30, 20], 1)]));
    expect(one!.get('enable_support')).toBeUndefined();
    const z = unzipSync(make([block('Shell', [20, 20, 20], 1, { support: false }), block('Body', [30, 30, 20], 1)]).bytes), marks = Object.keys(z).filter((k) => /^3D\/Objects\/.*\.model$/.test(k)).flatMap((k) => strFromU8(z[k]!).split('<object ').slice(1).map((o) => [...o.matchAll(/paint_supports="8"/g)].length));
    expect(marks.sort((a, b) => a - b)).toEqual([0, 12]);
    expect(objectsOf(make([block('Shell', [20, 20, 20], 1, { support: false })]))[0]!.get('enable_support')).toBe('0');
  });
  it('keeps what was changed for one part: in its volume where Bambu Studio can, else as an object by itself', () => {
    const body = block('Body', [30, 30, 20], 1), walls = objectsOf(make([block('Arm', [20, 20, 20], 1, { own: { wall_loops: '5' } }), body]));
    expect(walls).toHaveLength(1);
    expect(walls[0]!.volumes.map((v) => v.get('wall_loops'))).toEqual(['5', undefined]);
    // One object for a color, also where one part is to have no brim; only where "where needed" was chosen for the other does Bambu Studio decide, and for a whole object.
    const none = { own: { brim_type: 'no_brim' } }, tall = (own?: FigurePart['own']) => block('Body', [30, 30, 50], 1, own && { own });
    expect(objectsOf(make([block('Arm', [20, 20, 20], 1, none), tall()])).map((o) => [o.volumes.length, o.get('brim_type')])).toEqual([[2, 'no_brim']]);
    expect(objectsOf(make([block('Arm', [20, 20, 20], 1, none), tall({ brim_type: 'auto_brim' })])).map((o) => o.volumes.length)).toEqual([1, 1]);
  });
  it('uses support in the filament of the part, and refuses one of another material', () => {
    const settings = JSON.parse(strFromU8(unzipSync(make([block('Body', [30, 30, 20], 1)]).bytes)['Metadata/project_settings.config']!)) as Record<string, unknown>;
    expect(settings).toMatchObject({ enable_support: '1', support_filament: '0', support_interface_filament: '0' });
    const petg = cat.filaments.find((f) => f.name === 'Bambu PETG Basic')!;
    expect(buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [filaments[0]!, slotFor(petg, petg.colours[0]!)], parts: [block('Body', [30, 30, 20], 1)], byColour: true, touch: 2 }).ok).toBe(false);
  });
  it('says the purge amounts between all filaments of the file', () => {
    const s = JSON.parse(strFromU8(unzipSync(make([1, 2, 3].map((f) => block(`part ${f}`, [10, 10, 10], f))).bytes)['Metadata/project_settings.config']!)) as { flush_volumes_matrix: string[] };
    expect(s.flush_volumes_matrix.length % 9).toBe(0);
    expect(s.flush_volumes_matrix.filter((v) => Number(v) > 0).length).toBe((s.flush_volumes_matrix.length / 9) * 6);
  });
  it('leaves parts painted in several filaments on plates of their own, as before', () => {
    const r = make([block('Hair', [20, 20, 20], 1), block('Eyes', [20, 20, 20], 2, { paint: [0, 0, 3, 3, 0, 0, 0, 0, 0, 0, 0, 0] })]);
    expect(r.plates).toEqual([[1], [2, 3]]);
  });
  it('makes the plates as before when it is not asked', () => {
    const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts: [block('Hair', [20, 20, 20], 1), block('Band', [20, 20, 20], 1), block('Body', [20, 20, 20], 2)] });
    expect(r.ok && r.summary.plates.map((p) => p.objects)).toEqual([['Hair', 'Band'], ['Body']]);
  });
});

describe('planning the plates', () => {
  const area = { wideMm: 250, deepMm: 250, highMm: 250 }, room = { aroundMm: 70, underRodMm: 25, underLidMm: 120 }, rect = (w: number, d: number): number[] => [0, 0, w, 0, w, d, 0, d];
  const part = (object: string, w: number, d: number, heightMm: number): ColourPart => ({ object, filament: 1, outline: rect(w, d), heightMm, brimMm: 0 }), plan = (list: ColourPart[]) => colourPlates(list, area, room, () => true, byColourDefaults).plates!;
  it('fits four rectangles around a square with the full gap', () => {
    const sizes = [...Array.from({ length: 4 }, () => [150, 80]), [56, 56]];
    const plates = plan(sizes.map(([w, d]) => part('a', w!, d!, 2)));
    expect(plates).toHaveLength(1);
    const placed = plates[0]!.flat();
    expect(placed.map((p) => p.part)).toEqual([0, 1, 2, 3, 4]);
    const boxes = placed.map(({ part, spin, x, y }) => {
      const [w, d] = sizes[part]!;
      return { x, y, right: x + (spin ? d! : w!), back: y + (spin ? w! : d!) };
    });
    for (const [i, a] of boxes.entries()) {
      expect(Math.min(a.x, a.y, area.wideMm - a.right, area.deepMm - a.back)).toBeGreaterThanOrEqual(0);
      for (const b of boxes.slice(i + 1)) expect(Math.max(a.x - b.right, b.x - a.right, a.y - b.back, b.y - a.back)).toBeGreaterThanOrEqual(byColourDefaults.gapMm);
    }
  });
  it('turns a long part where that saves a plate', () => {
    // Side by side only when both stand narrow.
    const p = plan([part('a', 160, 30, 10), part('b', 30, 160, 10), part('c', 160, 40, 10)]);
    expect(p).toHaveLength(1);
    expect(p[0]!.flat().some((m) => m.spin % 180 !== 0)).toBe(true);
  });
  it('lets no more than one tall color stand in the way of the rod, and none under the lid but the last', () => {
    // Two that are tall fit behind each other, not beside each other.
    const [one] = plan([part('a', 80, 80, 60), part('b', 80, 80, 50)]);
    expect(Math.abs(one![0]![0]!.y - one![1]![0]!.y)).toBeGreaterThanOrEqual(150 - 1e-6);
    expect(one!.map((o) => o[0]!.part)).toEqual([1, 0]);
    expect(plan([part('a', 20, 20, 130), part('b', 20, 20, 130)])).toHaveLength(2);
  });
  it('cuts a color that is too much for one plate, and empties a plate the others have room for', () => {
    const p = plan([...Array.from({ length: 5 }, () => part('a', 120, 120, 20)), part('b', 40, 40, 10)]);
    expect(p).toHaveLength(2);
    expect(p.flat(2).map((m) => m.part).sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it('says which part is too large', () => expect(colourPlates([part('a', 20, 20, 10), part('b', 300, 300, 10)], area, room, () => true, byColourDefaults)).toEqual({ plates: null, large: [1] }));
  it('finds the places of a color again whose parts came together in another order', () => {
    // A part that moves to another plate joins the end of its color there, and the outlines of that color may be known already in another order.
    let seed = 1;
    const next = (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    for (let n = 0; n < 1500; n++) {
      const list = Array.from({ length: 20 }, () => part('abcd'[Math.floor(next() * 4)]!, 15 + next() * 90, 15 + next() * 90, 5 + next() * 60)), r = colourPlates(list, area, room, () => true, byColourDefaults);
      expect(r.plates!.flat(2).map((p) => p.part).sort((a, b) => a - b), `plate ${n}`).toEqual(list.map((_, i) => i));
    }
  }, 60_000);
  it('plans thirty parts in twelve colors in good time', () => {
    const list = Array.from({ length: 30 }, (_, i) => part(String(i % 12), 15 + ((i * 7) % 30), 12 + ((i * 5) % 25), 5 + ((i * 11) % 60))), t = performance.now(), p = colourPlates(list, area, room, (of) => new Set(of.map((i) => i % 12)).size <= 4, byColourDefaults).plates!;
    expect(p.length).toBeLessThanOrEqual(4);
    expect(performance.now() - t).toBeLessThan(8000);
  });
  it('gives parts of one object the thinnest layers any of them needs at each height', () => {
    const at = (list: [number, number][]): string => [0, 0.2, 0.2, 0.2, ...list.flat()].join(';'), one = finestOf([at([[5, 0.1], [10, 0.2]]), at([[5, 0.2], [20, 0.2]])]);
    expect(one).toBe('0;0.2;0.2;0.2;5;0.1;10;0.2;20;0.2');
    expect(topsOfProfile(one, 0.2, 20).at(-1)).toBeGreaterThan(19.8);
  });
});
