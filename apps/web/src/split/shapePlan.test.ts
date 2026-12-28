/** The plan by shape and colour on two made-up dolls: what comes apart, in which order it is joined, and that nothing changed by hand is touched. */
import { beforeAll, describe, expect, it } from 'vitest';
import { figureParts, loadEngine, neighboursOf, packChoice, paletteOf, triangleArea, unpackChoice, withoutSpecks } from '@charm-studio/mesh';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { DOLL_PARTS, makeDoll, type Doll, type DollLook, type DollPart } from '../../../../packages/mesh/test/doll';
import { planAt, planFurther, type HadPart, type ShapeItem, type ShapePlan } from './shapeLevels';
import { partsOf, rootsAt, shapeFigure } from './shapePlan';

type Rgb = [number, number, number];
interface Made { doll: Doll; plan: ShapePlan; names: string[] }
const made = {} as Record<DollLook, Made>;

const ownOf = ({ rgb }: Doll) => (t: number): Rgb => [rgb[3 * t]!, rgb[3 * t + 1]!, rgb[3 * t + 2]!];
const fineOf = (doll: Doll) => { const pal = paletteOf(doll.mesh, doll.rgb, D.filaments.most, D.manyColours.paletteOne); return figureParts(doll.mesh, withoutSpecks(doll.mesh, pal.of, D.project.leastPatchMm2), pal.colours.map((c) => c.rgb), ownOf(doll), D.manyColours, Int32Array.from(neighboursOf(doll.mesh.indices, doll.mesh.positions.length / 3)))!; };
function planOf(doll: Doll): ShapePlan {
  const { mesh, rgb } = doll, pal = paletteOf(mesh, rgb, D.filaments.most, D.manyColours.paletteOne), colours = pal.colours.map((c) => c.rgb), palette = withoutSpecks(mesh, pal.of, D.project.leastPatchMm2), own = (t: number): Rgb => [rgb[3 * t]!, rgb[3 * t + 1]!, rgb[3 * t + 2]!];
  const near = Int32Array.from(neighboursOf(mesh.indices, mesh.positions.length / 3)), fine = figureParts(mesh, palette, colours, own, D.manyColours, near)!, figure = shapeFigure(mesh, near, fine, colours, own, [0, -1, 0], D.shapeParts, D.manyColours);
  return { figure, mesh, shown: mesh, shownOf: () => figure.of, colours, pack: (on) => packChoice(mesh, on), connector: () => 'peg', sizes: D.shapeParts, groove: D.manyColours.groove, many: D.manyColours, made: new Map(), pieces: new Map() };
}
beforeAll(async () => {
  const engine = await loadEngine();
  for (const look of ['round', 'tall'] as const) { const doll = makeDoll(engine, look, { edgeMm: 1.3 }), plan = planOf(doll); made[look] = { doll, plan, names: planAt(plan, plan.figure.natural).items.map((i) => i.name) }; }
}, 240_000);

const skin = ({ mesh }: Doll, on: ArrayLike<number>, may: (t: number) => boolean = () => true): number => { let a = 0; for (let t = 0; t < on.length; t++) if (on[t] && may(t)) a += triangleArea(mesh.positions, mesh.indices, t); return a; };
const had = (items: readonly ShapeItem[], keep: readonly number[] = [], off: readonly number[] = []): HadPart[] => items.map((i, k) => ({ object: i.object, keep: keep.includes(k) || off.includes(k), off: off.includes(k) }));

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
