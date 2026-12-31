/** The plan by shape and colour on two made-up dolls: what comes apart, in which order it is joined, and that nothing changed by hand is touched. */
import { beforeAll, describe, expect, it } from 'vitest';
import { figureParts, loadEngine, neighboursOf, packChoice, paletteOf, triangleArea, unpackChoice, withoutSpecks } from '@charm-studio/mesh';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { DOLL_PARTS, makeDoll, type Doll, type DollLook, type DollPart } from '../../../../packages/mesh/test/doll';
import { planAt, planFurther, type HadPart, type ShapeItem, type ShapePlan } from './shapeLevels';
import { bandBetween, byThread, partsOf, rootsAt, shapeFigure, skinHome, sleevesLast, stainOf, type ShapePlanSizes } from './shapePlan';

type Rgb = [number, number, number];
interface Made { doll: Doll; plan: ShapePlan; names: string[] }
const made = {} as Record<DollLook, Made>;

const ownOf = ({ rgb }: Doll) => (t: number): Rgb => [rgb[3 * t]!, rgb[3 * t + 1]!, rgb[3 * t + 2]!];
const fineOf = (doll: Doll) => { const pal = paletteOf(doll.mesh, doll.rgb, D.filaments.most, D.manyColours.paletteOne); return figureParts(doll.mesh, withoutSpecks(doll.mesh, pal.of, D.project.leastPatchMm2), pal.colours.map((c) => c.rgb), ownOf(doll), D.manyColours, Int32Array.from(neighboursOf(doll.mesh.indices, doll.mesh.positions.length / 3)))!; };
function planOf(doll: Doll, sizes: ShapePlanSizes = D.shapeParts): ShapePlan {
  const { mesh, rgb } = doll, pal = paletteOf(mesh, rgb, D.filaments.most, D.manyColours.paletteOne), colours = pal.colours.map((c) => c.rgb), palette = withoutSpecks(mesh, pal.of, D.project.leastPatchMm2), own = (t: number): Rgb => [rgb[3 * t]!, rgb[3 * t + 1]!, rgb[3 * t + 2]!];
  const near = Int32Array.from(neighboursOf(mesh.indices, mesh.positions.length / 3)), fine = figureParts(mesh, palette, colours, own, D.manyColours, near)!, figure = shapeFigure(mesh, near, fine, colours, own, [0, -1, 0], sizes, D.manyColours);
  return { figure, mesh, shown: mesh, shownOf: () => figure.of, colours, pack: (on) => packChoice(mesh, on), connector: () => 'peg', sizes: D.shapeParts, groove: D.manyColours.groove, many: D.manyColours, made: new Map(), pieces: new Map() };
}
beforeAll(async () => {
  const engine = await loadEngine();
  for (const look of ['round', 'tall'] as const) { const doll = makeDoll(engine, look, { edgeMm: 1.3 }), plan = planOf(doll); made[look] = { doll, plan, names: planAt(plan, plan.figure.natural).items.map((i) => i.name) }; }
}, 240_000);

const skin = ({ mesh }: Doll, on: ArrayLike<number>, may: (t: number) => boolean = () => true): number => { let a = 0; for (let t = 0; t < on.length; t++) if (on[t] && may(t)) a += triangleArea(mesh.positions, mesh.indices, t); return a; };
const had = (items: readonly ShapeItem[], keep: readonly number[] = [], off: readonly number[] = []): HadPart[] => items.map((i, k) => ({ object: i.object, keep: keep.includes(k) || off.includes(k), off: off.includes(k) }));

it('a small open mouth is a part with all its colour, and nothing else of the plan changes; a closed smile stays on the face', async () => {
  const engine = await loadEngine(), { smallMouth } = D.shapeParts, at = (doll: Doll, sizes: ShapePlanSizes = D.shapeParts) => { const { figure } = planOf(doll, sizes), id = figure.pieces.findIndex((q) => q.name === 'Mouth'), roots = rootsAt(figure, figure.natural); return { figure, id, apart: id >= 0 && figure.pieces[id]!.mm2 > 0 && roots[id] === id }; };
  const doll = makeDoll(engine, 'tall', { edgeMm: 0.9 }), open = at(doll), before = at(doll, { ...D.shapeParts, smallMouth: { ...smallMouth, openMm: 99 } });
  expect(open.apart).toBe(true);
  expect(open.figure.pieces[open.id]!.mm2).toBeLessThan(D.manyColours.leastMm2);
  expect(before.apart).toBe(false);
  expect(open.figure.natural).toBe(before.figure.natural + 1);
  // Only face and mouth have another line between them.
  const face = open.figure.pieces.findIndex((q) => q.name === 'Face'), both = [face, open.id];
  expect(open.figure.of.every((v, t) => v === before.figure.of[t] || (both.includes(v) && both.includes(before.figure.of[t]!)))).toBe(true);
  // None of the colour of the mouth is left on the face.
  const red = (t: number): boolean => DOLL_PARTS[doll.truth[t]!] === 'face' && doll.rgb[3 * t + 1]! < 0.5 * doll.rgb[3 * t]! && doll.rgb[3 * t + 2]! > doll.rgb[3 * t + 1]!, all = doll.truth.map((_, t) => Number(red(t))), on = open.figure.of.map((v) => Number(v === open.id));
  expect(skin(doll, on, red) / skin(doll, all)).toBeGreaterThan(0.95);
  expect(skin(doll, before.figure.of.map((v) => Number(v === before.id)), red) / skin(doll, all)).toBeLessThan(0.9);
  expect(at(makeDoll(engine, 'tall', { edgeMm: 0.9, mouthMm: 0.5 })).apart).toBe(false);
}, 240_000);

it('neck and shoulders stay on the face, with no seam under the chin, and are a part when more are asked for', async () => {
  // The neck of this doll is worth 0.23: with a part from 0.2 on it would be one, if the rule were not there.
  const doll = makeDoll(await loadEngine(), 'tall', { edgeMm: 1.3, shoulders: true }), { skin } = D.shapeParts;
  const stays = (neck: number): boolean => {
    const { figure } = planOf(doll, { ...D.shapeParts, natural: 0.2, skin: { ...skin, hands: 0.1, neck } }), face = figure.pieces.findIndex((q) => q.name === 'Face'), under = figure.pieces.findIndex((q) => q.from === face && q.top < figure.pieces[face]!.mid[2] && q.mm2 > 100), at = (count: number): boolean => { const roots = rootsAt(figure, count); return roots[under] === roots[face]; };
    expect(under).toBeGreaterThan(0);
    expect(at(figure.most)).toBe(false);
    return at(figure.natural);
  };
  expect(stays(1)).toBe(true);
  expect(stays(0)).toBe(false);
  // As large as the face, with the arms on it, it would be a part.
  expect(stays(0.5)).toBe(false);
}, 120_000);

it('where the color of a band runs into that of the hair is no part, but goes with the band', () => {
  const colours = [[250, 200, 70], [120, 180, 230], [250, 200, 175], [200, 190, 130], [60, 160, 60], [240, 195, 90]] as const, stain = D.shapeParts.stain;
  const piece = (mm2: number, by: [number, number][], beside: number[] = []) => ({ mm2, by: new Map(by), beside: new Map(beside.map((k) => [k, 10])) });
  // Hair, the band, the face, and the small piece beside them.
  const at = (by: [number, number][], beside = [0, 2, 1]) => stainOf([piece(3000, [[0, 3000]]), piece(500, [[1, 500]]), piece(1000, [[2, 1000]]), piece(56, by, beside)], 3, colours, stain);
  expect(at([[3, 24], [0, 16], [1, 16]])).toBe(1);
  // One color of its own, though it lies between the two: a thing.
  expect(at([[3, 50], [0, 6]])).toBe(-1);
  // Many colors that are no mixture of the two, and one that is not beside both.
  expect(at([[4, 27], [2, 15], [1, 14]])).toBe(-1);
  expect(at([[3, 24], [0, 16], [1, 16]], [0])).toBe(-1);
  // Next to nothing of the other color.
  expect(at([[0, 27], [5, 27], [1, 2]])).toBe(-1);
});

it('hair in front of a band and hair behind it are two parts, and nothing else is', () => {
  const piece = (mm2: number, from: number, beside: [number, number][]) => ({ mm2, from, beside: new Map(beside) });
  // Face, hair behind, the band, and the hair in front that was cut from the hair behind.
  const at = (line: number, along = 109, change: { mm2?: number; band?: number; hair?: boolean; body?: number; free?: boolean } = {}) =>
    bandBetween([piece(8000, -1, []), piece(3161, -1, [[2, 137], [3, line]]), piece(change.band ?? 504, -1, [[1, 137], [3, along], [0, change.body ?? 30]]), piece(change.mm2 ?? 1490, 1, [[1, line], [2, along], ...(change.free ? [] : [[0, 139] as [number, number]])])], (i) => i === 1 || (i === 3 && change.hair !== false), 0, D.shapeParts.bandBetween, 130);
  expect(at(21.8)).toEqual([3]);
  // Parted by nothing but the band.
  expect(at(0)).toEqual([3]);
  // A band that only touches both, hair that is one round it.
  expect(at(31, 31)).toEqual([]);
  // A braid below its tie.
  expect(at(0, 109, { free: true })).toEqual([]);
  // A collar: it lies on the body more than on the hair.
  expect(at(0, 109, { body: 200 })).toEqual([]);
  // A lock, something larger than the hair in front, and what is no hair.
  expect([at(21.8, 109, { mm2: 90, band: 50 }), at(21.8, 109, { band: 1600 }), at(21.8, 109, { hair: false })]).toEqual([[], [], []]);
});

it('a neck that hangs on an arm by a thread of skin is a part of its own, and nothing else is', () => {
  // Pieces: the dress, the face, an arm, and a neck cut from the arm, with a line of so many mm between the last two.
  const at = (line: number, change: Partial<{ mm2: number; colour: number; from: number }> = {}) => {
    const piece = (mm2: number, colour: number, from: number, beside: [number, number][]) => ({ mm2, by: new Map([[colour, mm2]]), from, beside: new Map(beside) });
    return byThread([piece(5000, 1, -1, []), piece(760, 7, -1, [[3, 18]]), piece(295, 7, 1, [[3, line]]), piece(change.mm2 ?? 280, change.colour ?? 7, change.from ?? 2, [[2, line], [1, 18]])], 1, D.shapeParts.skin.thread, 130);
  };
  expect(at(1.3)).toEqual([3]);
  // A wrist or a neck is a line of many mm: such skin goes on.
  expect(at(12)).toEqual([]);
  expect(at(4)).toEqual([]);
  // No line at all, a crumb, something of another colour, and what was cut from the face are as they were.
  expect(at(0)).toEqual([]);
  expect(at(1.3, { mm2: 100 })).toEqual([]);
  expect(at(1.3, { colour: 4 })).toEqual([]);
  expect(at(1.3, { from: 1 })).toEqual([]);
});

it('a strip of skin at the end of a sleeve goes to the arm, so that the seam runs where the colours meet; a crumb and a patch of its own stay', async () => {
  // A rod along x: arm (skin) up to 20, the sleeve from there on, whose first 3 mm are skin too.
  const { Manifold: Solid } = await loadEngine(), q = Solid.cylinder(50, 5, 5, 48).rotate([0, 90, 0]).refineToLength(0.8).getMesh(), mesh = { positions: Float32Array.from(q.vertProperties), indices: q.triVerts }, near = Int32Array.from(neighboursOf(mesh.indices, mesh.positions.length / 3)), n = near.length / 3;
  const at = (t: number): number => [0, 1, 2].reduce((s, k) => s + mesh.positions[3 * mesh.indices[3 * t + k]!]! / 3, 0), run = (paint: (x: number) => number): Int32Array => { const of = Int32Array.from({ length: n }, (_, t) => (at(t) < 20 ? 1 : 2)); skinHome(mesh, near, of, Uint8Array.from({ length: n }, (_, t) => paint(at(t))), 7, [3, 7, 4], [], D.shapeParts.skin, 1); return of; };
  const wrong = (of: Int32Array, edge: number): number => of.reduce((s, v, t) => s + Number(v !== (at(t) < edge ? 1 : 2)), 0);
  expect(wrong(run((x) => (x < 23 ? 7 : 4)), 23)).toBe(0);
  expect(wrong(run((x) => (x < 20.1 ? 7 : 4)), 20)).toBe(0);
  expect(wrong(run((x) => (x < 20 || (x > 30 && x < 33) ? 7 : 4)), 20)).toBe(0);
  // Most of it is skin: then it is no strip.
  expect(wrong(run((x) => (x < 40 ? 7 : 4)), 20)).toBe(0);
});
it('cuts the sleeves after the arms, behind long hair after that too, and what the hands hold still before them', () => {
  const run = (...names: string[]): string[] => sleevesLast(names.map((_, i) => i), names).map((i) => names[i]!);
  expect(run('Left eye', 'Left sleeve', 'Right sleeve', 'Bodice', 'Red, front', 'Arms', 'Hair')).toEqual(['Left eye', 'Red, front', 'Arms', 'Hair', 'Left sleeve', 'Right sleeve', 'Bodice']);
  expect(run('Left sleeve', 'Left arm', 'Bodice', 'Right arm', 'Right sleeve')).toEqual(['Left arm', 'Bodice', 'Right arm', 'Left sleeve', 'Right sleeve']);
  // Two arms that are parts of their own: the sleeves do not wait for the hair.
  expect(run('Left sleeve', 'Left arm', 'Right arm', 'Right sleeve', 'Hair')).toEqual(['Left arm', 'Right arm', 'Left sleeve', 'Right sleeve', 'Hair']);
  // A band round both shoulders is as the sleeves; with arms of their own it stays where it was.
  expect(run('Collar', 'Bodice', 'Arms', 'Hair')).toEqual(['Arms', 'Hair', 'Collar', 'Bodice']);
  expect(run('Collar', 'Left arm', 'Right arm', 'Bodice')).toEqual(['Collar', 'Left arm', 'Right arm', 'Bodice']);
  expect(run('Left sleeve', 'Bodice')).toEqual(['Left sleeve', 'Bodice']);
});
describe.each(['round', 'tall'] as const)('the %s doll', (look) => {
  it('has a short list with real names, each once', () => {
    const { names } = made[look];
    for (const n of ['Hair', 'Face', 'Left eye', 'Right eye', 'Left sleeve', 'Right sleeve']) expect(names).toContain(n);
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBeLessThanOrEqual(16);
  });
  it('tells the bodice from the skirt, also of one colour, and keeps the hair with its braid whole', () => {
    const { doll, plan } = made[look], { items } = planAt(plan, plan.figure.natural), of = (name: string): Uint8Array => unpackChoice(doll.mesh, items.find((i) => i.name === name)!.object), is = (...p: DollPart[]) => (t: number): boolean => p.includes(DOLL_PARTS[doll.truth[t]!]!);
    const all = new Uint8Array(doll.truth.length).fill(1), bodice = of('Bodice'), hair = of('Hair');
    expect(skin(doll, bodice, is('bodice')) / skin(doll, bodice)).toBeGreaterThan(0.85);
    expect(skin(doll, bodice, is('bodice')) / skin(doll, all, is('bodice'))).toBeGreaterThan(0.85);
    expect(skin(doll, hair, is('hair', 'braid')) / skin(doll, all, is('hair', 'braid'))).toBeGreaterThan(0.95);
  });
  it('has every number of parts from few to many, and one step joins two parts and changes no other', () => {
    const { plan } = made[look], f = plan.figure;
    let last: Set<string> | null = null;
    for (let n = f.most; n >= 2; n--) {
      const roots = rootsAt(f, n), parts = new Set(partsOf(plan.mesh, f, roots, plan.colours, plan.many).map((q) => q.pieces.join()));
      expect(parts.size).toBe(n);
      if (last) { expect([...last].filter((q) => !parts.has(q))).toHaveLength(2); expect([...parts].filter((q) => !last!.has(q))).toHaveLength(1); }
      last = parts;
    }
  });
  it('takes no skin twice but what lies on a part and comes off before it, as an eye on the face', () => {
    const { plan, doll } = made[look], { items, levels } = planAt(plan, plan.figure.natural), masks = items.map((i) => unpackChoice(doll.mesh, i.object)), face = items.findIndex((i) => i.name === 'Face'), eye = items.findIndex((i) => i.name === 'Left eye');
    expect(eye).toBeLessThan(face);
    expect(masks[eye]!.every((v, t) => !v || masks[face]![t])).toBe(true);
    masks.forEach((a, i) => masks.slice(i + 1).forEach((b) => { const both = skin(doll, a, (t) => !!b[t]); expect(both === 0 || Math.abs(both / skin(doll, a) - 1) < 1e-6).toBe(true); }));
    expect(levels.at).toBe(items.length + 1);
  });
});

it('leaves a row of buttons on the skirt, and takes them off when more parts are asked for', async () => {
  const doll = makeDoll(await loadEngine(), 'tall', { edgeMm: 1.3, buttons: true }), plan = planOf(doll), few = planAt(plan, plan.figure.natural).items, many = planAt(plan, plan.figure.most).items;
  expect(few.map((i) => i.name).sort()).toEqual(made.tall.names.slice().sort());
  expect(many.length).toBeGreaterThanOrEqual(few.length + 8);
});

it('takes off a gem in its setting, flat as it is, and divides the rest as without it', async () => {
  const doll = makeDoll(await loadEngine(), 'tall', { edgeMm: 0.9, raggedMm: 0, patches: 0, gem: true }), plan = planOf(doll), behind = (i: ShapeItem): boolean => { const on = unpackChoice(doll.mesh, i.object); let far = -Infinity; on.forEach((v, t) => { if (v) far = Math.max(far, doll.mesh.positions[3 * doll.mesh.indices[3 * t]! + 1]!); }); return far > 20 && skin(doll, on) < 160; };
  const { painted } = D.shapeParts, without = shapeFigure(plan.mesh, Int32Array.from(neighboursOf(doll.mesh.indices, doll.mesh.positions.length / 3)), fineOf(doll), plan.colours, ownOf(doll), [0, -1, 0], { ...D.shapeParts, painted: { ...painted, gem: [9, 9] } }, D.manyColours);
  const names = (f: ShapePlan['figure']): string[] => planAt({ ...plan, figure: f, made: new Map(), pieces: new Map() }, f.natural).items.map((i) => i.name);
  expect(planAt(plan, plan.figure.natural).items.filter(behind)).toHaveLength(1);
  expect(names(plan.figure)).toHaveLength(names(without).length + 1);
  expect(names(plan.figure)).toEqual(expect.arrayContaining(names(without)));
}, 120_000);

describe('changes by hand', () => {
  it('leaves kept parts exactly as they are at every number of parts', () => {
    const { plan } = made.tall, { items, levels } = planAt(plan, plan.figure.natural), k = items.findIndex((i) => i.name === 'Bodice'), j = items.findIndex((i) => i.name === 'Left eye'), list = had(items, [k], [j]);
    const now = planAt(plan, 0, list), few = planAt(plan, now.levels.least, list), many = planAt(plan, now.levels.most, list);
    for (const r of [few, many]) for (const q of [k, j]) expect(r.items.find((i) => i.had === q)?.object).toBe(items[q]!.object);
    // What is not ticked is no part, and the number asked for is the number there is.
    for (const r of [few, many]) expect(r.items.length).toBe(r.levels.at);
    expect(many.levels.at).toBeGreaterThan(few.levels.at);
    expect(now.levels.most).toBeLessThan(levels.most + 1);
  });
  it('keeps a part drawn by hand that is no whole piece', () => {
    const { plan, doll } = made.tall, { items } = planAt(plan, plan.figure.natural), k = items.findIndex((i) => i.name === 'Hair'), on = unpackChoice(doll.mesh, items[k]!.object);
    for (let t = 0; t < on.length; t++) if (doll.mesh.positions[3 * doll.mesh.indices[3 * t]! + 2]! > 135) on[t] = 0;
    const object = packChoice(doll.mesh, on), list = had(items).map((h, i) => (i === k ? { ...h, object } : h));
    for (const n of [4, 12]) expect(planAt(plan, n, list).items.find((i) => i.had === k)?.object).toBe(object);
  });
  it('splits one part further and touches no other', () => {
    const { plan, doll } = made.tall, few = planAt(plan, 6), k = few.items.reduce((b, i, q, l) => (skin(doll, unpackChoice(doll.mesh, i.object)) > skin(doll, unpackChoice(doll.mesh, l[b]!.object)) ? q : b), 0), was = unpackChoice(doll.mesh, few.items[k]!.object);
    const two = planFurther(plan, had(few.items), k)!, masks = two.map((i) => unpackChoice(doll.mesh, i.object));
    expect(two).toHaveLength(2);
    was.forEach((v, t) => { if (v !== (masks[0]![t]! | masks[1]![t]!)) throw new Error(`triangle ${t}`); });
    const list = few.items.flatMap((i, q) => (q === k ? two : [i])), after = planAt(plan, list.length + 1, had(list, [k, k + 1]));
    expect(after.items.map((i) => i.object).sort()).toEqual(list.map((i) => i.object).sort());
  });
  it('splits a single piece, the body among them, or says that there is no line', () => {
    const { plan, doll } = made.round, { items } = planAt(plan, plan.figure.most), all = had(items);
    const more = planFurther(plan, all, -1);
    if (more) { expect(more).toHaveLength(1); const on = unpackChoice(doll.mesh, more[0]!.object); for (const i of items) unpackChoice(doll.mesh, i.object).forEach((v, t) => { if (v && on[t]) throw new Error(`${i.name} ${t}`); }); }
    const eye = items.findIndex((i) => i.name === 'Left eye'), two = planFurther(plan, all, eye);
    expect(two === null || two.length === 2).toBe(true);
    // The numbers of parts still run from few to many.
    const f = plan.figure;
    expect(partsOf(plan.mesh, f, rootsAt(f, f.most), plan.colours, plan.many)).toHaveLength(f.most);
  });
});

it('gloves that touch are one part, as bare hands are, and two only when more parts are asked for', async () => {
  const bare = makeDoll(await loadEngine(), 'tall', { edgeMm: 1.3 }), rgb = Uint8Array.from(bare.rgb), { skin } = D.shapeParts;
  bare.truth.forEach((v, t) => { if (DOLL_PARTS[v] === 'arms') rgb.set([245, 245, 250], 3 * t); });
  const worth = (hands: number): number => {
    const { figure } = planOf({ ...bare, rgb }, { ...D.shapeParts, skin: { ...skin, hands } }), much = figure.pieces.map(() => 0);
    bare.truth.forEach((v, t) => { if (DOLL_PARTS[v] === 'arms') much[figure.of[t]!]! += triangleArea(bare.mesh.positions, bare.mesh.indices, t); });
    // The two that most of the arms are in: the one is taken off the other.
    const [a, b] = much.map((_, k) => k).sort((x, y) => much[y]! - much[x]!) as [number, number], [one, other] = figure.pieces[a]!.from === b ? [b, a] : [a, b];
    expect(figure.pieces[other]!.from).toBe(one);
    return figure.pieces[other]!.worth;
  };
  expect(worth(0.1)).toBe(0.1);
  expect(worth(1)).toBeGreaterThan(0.1);
  expect(worth(skin.hands)).toBeLessThan(D.shapeParts.natural);
}, 120_000);
