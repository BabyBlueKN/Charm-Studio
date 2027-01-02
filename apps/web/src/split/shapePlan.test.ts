/** The plan by shape and colour on two made-up dolls: what comes apart, in which order it is joined, and that nothing changed by hand is touched. */
import { beforeAll, describe, expect, it } from 'vitest';
import { figureParts, loadEngine, neighboursOf, packChoice, paletteOf, triangleArea, unpackChoice, withoutSpecks } from '@charm-studio/mesh';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { DOLL_PARTS, makeDoll, type Doll, type DollLook, type DollPart } from '../../../../packages/mesh/test/doll';
import { planAt, planFurther, type HadPart, type ShapeItem, type ShapePlan } from './shapeLevels';
import { joined, partsOf, rootsAt, shapeFigure, skinHome, sleevesLast, type Piece, type ShapePlanSizes } from './shapePlan';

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

it('takes the left one of two alike before the right one, whichever is larger by a hair', () => {
  const { plan } = made.tall, f = plan.figure, roots = rootsAt(f, f.natural);
  // Every piece on one side a little larger or smaller than it was: far less than a model moved by 0.003 mm changes them from one another.
  const leaned = (by: number) => ({ ...f, pieces: f.pieces.map((q) => ({ ...q, mm2: q.mm2 * (q.left + q.right > 0 ? 1 + by : 1 - by) })) });
  const at = (by: number): string[] => { const g = leaned(by); return partsOf(plan.mesh, g, roots, plan.colours, plan.many).map((q) => q.name); };
  const one = at(0.002), other = at(-0.002), pairs = one.filter((n) => n.startsWith('Left ')).map((n) => [n, n.replace('Left', 'Right')] as const).filter(([, r]) => one.includes(r));
  expect(other).toEqual(one);
  expect(pairs.length).toBeGreaterThan(1);
  for (const [l, r] of pairs) expect(one.indexOf(l), l).toBeLessThan(one.indexOf(r));
  // And which of the two is given up first when there are to be fewer parts.
  expect(joined(leaned(0.002).pieces)).toEqual(joined(leaned(-0.002).pieces));
});
const piece = (mm2: number, low: number, top: number, wide: number, aside = 0): Piece => ({ mm2, by: new Map(), beside: new Map([[0, 10]]), mid: [aside, 0, (low + top) / 2], n: [0, 0, 0], top, low, left: wide / 2 + aside, right: aside - wide / 2, name: '', openings: 0, small: false, worth: 1, from: -1 });
const side = (mm2: number, x: number): Piece => piece(mm2, 40, 60, 8, x);
const removal = (...parts: Piece[]): number[] => joined([piece(5000, 0, 100, 60), ...parts]).map((j) => j.from);

it('keeps inner and outer mirror pairs separate when two areas cross', () => {
  for (const delta of [-0.003, 0, 0.003]) {
    expect(removal(side(499, -10), side(500 + delta, 22), side(501, -22), side(500, 10))).toEqual([4, 1, 2]);
  }
  // Only the closer of two candidates has a match in both directions.
  expect(removal(side(499, -11), side(500, -10), side(501, 10))).toEqual([1, 3]);
  expect(removal(side(499, -11), side(500, -9), side(501, 10))).toEqual([1, 2]);
});

it('keeps size order near the center and switches once on the way to the mirror position', () => {
  const order = (x: number): number[] => removal(side(950, -14), side(1000, x), side(300, 0));
  const border = 100 * D.partNames.alike.place;
  for (const x of [0, border]) {
    for (const shift of [-0.003, 0, 0.003]) expect(order(x + shift)).toEqual([3, 1]);
  }
  // Even a close mirror match stays in size order across the center cutoff.
  for (let step = -100; step <= 100; step++) {
    expect(removal(side(950, -4), side(1000, border + step / 1000), side(300, 0))).toEqual([3, 1]);
  }
  const changes: number[] = [];
  let previous = order(0);
  for (let step = 1; step <= 200; step++) {
    const next = order(step * 14 / 200);
    if (next.join() !== previous.join()) changes.push(step);
    previous = next;
  }
  expect(changes).toEqual([158]);
  expect(previous).toEqual([3, 2]);
});

it('takes the front and the back of a shirt for no pair, wherever their middles lie', () => {
  // Body, front of the shirt, its back, hat and shoe: all in the middle but for 0.003 mm.
  const order = (back: number, aside: number): number[] => joined([piece(5000, 0, 100, 40), piece(1000, 40, 70, 30, aside), piece(back, 40, 70, 30), piece(400, 90, 110, 20), piece(300, 0, 10, 12)]).map((j) => j.from);
  for (const back of [950, 920]) for (const aside of [0.003, 0, -0.003]) expect(order(back, aside), `${back} ${aside}`).toEqual([4, 3, 2]);
});
it('keeps the order by size where two are not alike', () => {
  const { plan } = made.tall, f = plan.figure, sizes = (by: number) => joined(f.pieces.map((q) => ({ ...q, mm2: q.mm2 * (q.left + q.right > 0 ? by : 1), worth: 1 }))).map((j) => j.from), a = sizes(1.3), b = sizes(1 / 1.3);
  expect(a).not.toEqual(b);
});

const skin = ({ mesh }: Doll, on: ArrayLike<number>, may: (t: number) => boolean = () => true): number => { let a = 0; for (let t = 0; t < on.length; t++) if (on[t] && may(t)) a += triangleArea(mesh.positions, mesh.indices, t); return a; };
const had = (items: readonly ShapeItem[], keep: readonly number[] = [], off: readonly number[] = []): HadPart[] => items.map((i, k) => ({ object: i.object, keep: keep.includes(k) || off.includes(k), off: off.includes(k) }));

it('a small open mouth is a part with all its color, and nothing else of the plan changes; a closed smile stays on the face', async () => {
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

it('a strip of skin at the end of a sleeve goes to the arm, so that the seam runs where the colors meet; a crumb and a patch of its own stay', async () => {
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
  it('tells the bodice from the skirt, also of one color, and keeps the hair with its braid whole', () => {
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
