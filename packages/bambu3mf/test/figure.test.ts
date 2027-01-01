import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { slotFor } from '@charm-studio/catalog';
import { buildFigureProject, paintMark, type FigurePart } from '../src';

const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 6).map((c) => slotFor(basic, c));
const block = (name: string, size: number, filament: number, paint?: number[]): FigurePart => ({
  name, filament, ...(paint && { paint }),
  positions: [0, 0, 0, size, 0, 0, size, size, 0, 0, size, 0, 0, 0, size, size, 0, size, size, size, size, 0, size, size],
  indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
});
const make = (parts: FigurePart[], printerId = 'N2S') => buildFigureProject({ title: 'Figure', catalog: cat, presets: bambuPresets, printerId, filaments, parts });
const top = [0, 0, 3, 3, 0, 0, 0, 0, 0, 0, 0, 0];

describe('a figure as a Bambu Studio project', () => {
  it('carries what to know about it, such as filament to cut, as its description, and nothing when there is nothing', () => {
    const text = (note?: string): string => { const r = buildFigureProject({ title: 'F', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts: [block('Body', 20, 1)], ...(note && { note }) }); if (!r.ok) throw new Error('not made'); return strFromU8(unzipSync(r.bytes)['3D/3dmodel.model']!); };
    expect(text('Cut 2 pieces\nArm & Body: 2')).toContain('<metadata name="Description">Cut 2 pieces\nArm &amp; Body: 2</metadata>');
    expect(text()).not.toContain('Description');
  });
  it("writes Bambu Studio's marks for painted triangles", () => expect([1, 2, 3, 4, 5, 12, 13, 16].map(paintMark)).toEqual(['4', '8', '0C', '1C', '2C', '9C', 'AC', 'DC']));
  it('gives parts of one color a plate per color, and names only the filaments that are used', () => {
    const r = make([block('Hair', 20, 5), block('Apple', 10, 2), block('Band', 8, 5), block('Body', 30, 4, top)]);
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    expect(r.plates).toEqual([[4], [1], [2, 3]]); // 2, 3, 4, 5 became 1, 2, 3, 4
    expect(r.summary.plates.map((p) => p.objects)).toEqual([['Hair', 'Band'], ['Apple'], ['Body']]);
    const z = unzipSync(r.bytes), cfg = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Record<string, unknown>;
    expect(cfg).toMatchObject({ printer_settings_id: 'Bambu Lab A1 0.4 nozzle', enable_support: '1', filament_colour: [1, 2, 3, 4].map((i) => filaments[i]!.hex.toUpperCase()) });
    const body = strFromU8(z['3D/Objects/object_7.model']!);
    expect([...body.matchAll(/paint_color="([^"]+)"/g)].map((m) => m[1])).toEqual(['8', '8']);
    expect(strFromU8(z['3D/Objects/object_1.model']!)).not.toContain('paint_color');
  });
  it('keeps every size: a part reads back from the file as it went in, to a millionth of a mm, and not mirrored', () => {
    // A wedge with no two sides alike: 37.123456 by 21.5 by 9.87654 mm, its high end at x = 0.
    const wedge: FigurePart = { name: 'Wedge', filament: 1, positions: [0, 0, 0, 37.123456, 0, 0, 37.123456, 21.5, 0, 0, 21.5, 0, 0, 0, 9.87654, 0, 21.5, 9.87654], indices: [0, 3, 2, 0, 2, 1, 0, 1, 4, 3, 5, 2, 1, 2, 5, 1, 5, 4, 0, 4, 5, 0, 5, 3] };
    const r = make([wedge]);
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    const z = unzipSync(r.bytes), file = Object.keys(z).find((k) => /^3D\/Objects\/.*\.model$/.test(k))!, got = [...strFromU8(z[file]!).matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])]);
    expect(got).toHaveLength(6);
    // The points as they went in, but for where the part is put on the plate: the same for all of them.
    const move = got[0]!.map((v, k) => v - wedge.positions[k]!);
    got.forEach((q, i) => q.forEach((v, k) => expect(Math.abs(v - move[k]! - wedge.positions[3 * i + k]!)).toBeLessThan(1e-6)));
    // Nothing in the file turns or stretches the part afterwards: every transform is a move.
    for (const [, t] of Object.values(z).flatMap((b) => [...strFromU8(b).matchAll(/transform="([^"]+)"/g)])) expect(t!.split(' ').slice(0, 9).map(Number)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });
  it('turns supports off only for the part that brings its own', () => {
    const r = make([{ ...block('Shell', 20, 1), support: false }, block('Body', 20, 1)]);
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    const z = unzipSync(r.bytes), objects = strFromU8(z['Metadata/model_settings.config']!).split('<object ').slice(1);
    expect((JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Record<string, unknown>)['enable_support']).toBe('1');
    expect(objects.map((o) => [/key="name" value="([^"]+)"/.exec(o)![1], /key="enable_support" value="([^"]+)"/.exec(o)?.[1]])).toEqual([['Shell', '0'], ['Body', undefined]]);
  });
  it('writes a support that only touches as an object of its own, where it stands beside the part', () => {
    const post = block('', 4, 1), beside = { positions: post.positions as number[], indices: post.indices };
    // It ends exactly where the part begins, and is painted by nothing.
    const support = { ...beside, positions: beside.positions.map((v, i) => (i % 3 === 0 ? v - 4 : v)) }, r = make([{ ...block('Shell', 20, 1), support: false, beside: support }, block('Body', 20, 1)]);
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    expect(r.summary.plates.map((p) => p.objects)).toEqual([['Shell', 'Shell, support', 'Body']]);
    const z = unzipSync(r.bytes), objects = strFromU8(z['Metadata/model_settings.config']!).split('<object ').slice(1);
    expect(objects.map((o) => /key="enable_support" value="([^"]+)"/.exec(o)?.[1])).toEqual(['0', '0', undefined]);
    // The middles of both: 12 mm apart along x, 8 along y.
    const at = [...strFromU8(z['3D/3dmodel.model']!).matchAll(/transform="1 0 0 0 1 0 0 0 1 (\S+) (\S+) (\S+)"/g)].slice(-3).map((m) => m.slice(1).map(Number));
    expect(at[0]!.map((v, k) => Number((v - at[1]![k]!).toFixed(4)))).toEqual([12, 8, 0]);
    // It counts for the room on the plate.
    expect(make([{ ...block('Wide', 252, 1), beside: { ...support, positions: support.positions.map((v, i) => (i % 3 === 0 ? 4 * v : v)) } }]).ok).toBe(false);
    // One after another two objects cannot touch: it is a volume of the part's object then, with walls of its own, which keeps the lines of both apart (tools/bambu/contact-test.ts).
    const t = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, inTurn: true, parts: [{ ...block('Shell', 20, 1), beside: support }] });
    if (!t.ok) throw new Error(t.issues.map((i) => i.message).join('; '));
    const [one, ...more] = strFromU8(unzipSync(t.bytes)['Metadata/model_settings.config']!).split('<object ').slice(1);
    expect(more).toHaveLength(0);
    expect(one!.split('<part ').slice(1).map((v) => [/key="name" value="([^"]*)"/.exec(v)![1], /key="wall_loops" value="([^"]+)"/.exec(v)?.[1]])).toEqual([['Shell', undefined], ['Shell, support', '3']]);
  });
  it('gives a part that asks for it a support of ours with a joined foot and a brim, and says what it is', () => {
    // On nothing but a thin leg at one side, with a hidden underside 12 mm up.
    const leg = block('', 6, 1), slab = block('', 20, 1), n = 8, part: FigurePart = { name: 'Arm', filament: 1, positions: [...(leg.positions as number[]).map((v, i) => (i % 3 === 2 ? 3.6 * v : i % 3 ? v : v - 6)), ...(slab.positions as number[]).map((v, i) => (i % 3 === 2 ? 12 + v / 2 : v))], indices: [...(leg.indices as number[]), ...(slab.indices as number[]).map((v) => v + n)], hidden: Array.from({ length: 24 }, (_, t) => (t < 2 || t === 12 || t === 13 ? 1 : 0)) };
    const at = (own: Record<string, string>, layoutOnly = false) => { const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, layoutOnly, parts: [{ ...part, own }, block('Body', 20, 1)] }); if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; ')); return r; };
    expect(at({}, true).cradles).toEqual([{ can: true, cradle: true, asked: false, made: null }, { can: false, asked: false, made: null }]);
    // With the smooth support chosen it is still offered: that one holds nothing, and this part would tip over.
    expect(at({ own_cradle: '1' }, true).cradles![0]).toMatchObject({ asked: true, cradle: true, lid: { kind: 'lid' } });
    expect(at({ own_cradle: '6' }, true).cradles![0]).toMatchObject({ asked: true, cradle: true, lid: { kind: 'legs' } });
    const look = at({ own_cradle: '5' }, true), said = look.cradles![0]!, z = unzipSync(at({ own_cradle: '5' }).bytes), arm = strFromU8(z['Metadata/model_settings.config']!).split('<object ')[1]!;
    expect(said.made).toMatchObject({ touches: 0, sure: false, slicerToo: false });
    expect(look.holds![0]).toMatchObject({ need: 'ok', fine: true, has: { brimMm: 6, foot: true } });
    expect(arm).toContain('Support of our own');
    expect(arm).toContain('Joined foot of the support');
    for (const [k, v] of [['brim_type', 'outer_only'], ['brim_width', '6'], ['brim_object_gap', '0'], ['enable_support', '0']]) expect(arm).toContain(`key="${k}" value="${v}"`);
    expect(arm).not.toContain('own_cradle');
    // Without the slicer's support ours is still made, and the check for what cannot stand counts it.
    const bare = (own: Record<string, string>, layoutOnly = false) => { const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, layoutOnly, parts: [{ ...part, own, noSlicer: true }, { ...block('Body', 20, 1), noSlicer: true }] }); if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; ')); return r; };
    expect(bare({ own_cradle: '5' }, true).cradles![0]).toMatchObject({ alone: true, made: { touches: 0 } });
    expect([bare({}, true).risks![0]?.why, bare({ own_cradle: '5' }, true).risks, at({}, true).risks![0]?.why]).toEqual(['top', [null, null], 'top']);
    // Nothing chosen: the smooth support stands below it by itself. It touches nowhere and holds nothing, so the part is named as without it.
    expect(bare({}, true).cradles![0]!.lid).toMatchObject({ self: true });
    expect(bare({}, true).holds![0]).toEqual(bare({ own_cradle: '0' }, true).holds![0]);
    const config = strFromU8(unzipSync(bare({ own_cradle: '5' }).bytes)['Metadata/model_settings.config']!);
    expect(config).toContain('Support of our own');
    expect(config.split('<object ').slice(1).map((o) => /key="enable_support" value="(\d)"/.exec(o)?.[1])).toEqual(['0', '0']);
  });
  it('gives a part its brim, and leaves room for it', () => {
    const r = make([{ ...block('Arm', 20, 1), brimMm: 5 }, block('Body', 20, 1)]);
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    const objects = strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!).split('<object ').slice(1);
    expect(objects.map((o) => ['brim_type', 'brim_width'].map((k) => new RegExp(`key="${k}" value="([^"]+)"`).exec(o)?.[1]))).toEqual([['outer_only', '5'], [undefined, undefined]]);
    // It fits the plate alone, but not with its brim.
    expect(make([block('Wide', 252, 1)]).ok).toBe(true);
    expect(make([{ ...block('Wide', 252, 1), brimMm: 5 }]).ok).toBe(false);
  });
  it('says what does not fit, instead of making it smaller', () => {
    const r = make([block('Giant', 300, 1)]);
    expect(r.ok).toBe(false);
    expect(r.issues[0]!.message).toBe('Giant does not fit. It is 300 mm tall. The Bambu Lab A1 can print up to 256 mm tall. Cut it smaller first.');
  });
  it('refuses a part whose color has no filament, and an unknown printer', () => {
    expect(make([block('A', 10, 9)]).issues[0]!.message).toContain('without a filament');
    expect(make([block('A', 10, 1)], 'nothing').issues[0]!.message).toBe('Choose your printer first.');
  });
  it('gives a tall part on little a joined foot in its own object, and a ring without a gap', () => {
    const tall: FigurePart = { ...block('Arm', 4, 2), positions: (block('', 4, 1).positions as number[]).map((v, i) => (i % 3 === 2 ? 6 * v : v)) }, other = block('Body', 30, 1);
    const at = (own?: FigurePart['own'], layoutOnly = true) => buildFigureProject({ title: 'F', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts: [own ? { ...tall, own } : tall, other], layoutOnly }), read = (r: ReturnType<typeof at>) => { if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; ')); return r; };
    expect(read(at()).holds!.map((h) => [h.need, h.fine])).toEqual([['foot', false], ['ok', true]]);
    const own = { joined_foot: '1', brim_type: 'outer_only', brim_width: '6' }, r = read(at(own));
    expect(r.holds![0]).toMatchObject({ need: 'foot', fine: true, has: { brimMm: 6, foot: true } });
    expect(r.feet!.map((f) => f.part)).toEqual([0]);
    const z = unzipSync(read(at(own, false)).bytes), arm = strFromU8(z['Metadata/model_settings.config']!).split('<object ').find((o) => o.includes('value="Arm"'))!;
    expect(arm).toContain('value="Joined foot"');
    for (const [k, v] of [['brim_type', 'outer_only'], ['brim_width', '6'], ['brim_object_gap', '0']]) expect(arm).toContain(`key="${k}" value="${v}"`);
    expect(arm).not.toContain('joined_foot');
  });
  it('makes one object of a part and its support when the support reaches lower', () => {
    const post = block('', 4, 1), beside = { indices: post.indices, positions: (post.positions as number[]).map((v, i) => (i % 3 === 2 ? v - 2 : i % 3 ? v : v - 5)) }, r = make([{ ...block('Shell', 20, 1), support: false, beside }]);
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    expect(r.summary.plates.map((p) => p.objects)).toEqual([['Shell']]);
  });
});
