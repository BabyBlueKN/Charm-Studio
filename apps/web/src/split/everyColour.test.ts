/** Every colour its own part, on a made-up doll with patches painted on: what comes off, what stays and why, and that nothing stays without being said. */
import { beforeAll, describe, expect, it } from 'vitest';
import { figureParts, loadEngine, neighboursOf, packChoice, paletteOf, triangleArea, unpackChoice, withoutSpecks } from '@charm-studio/mesh';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { DOLL_PARTS, makeDoll, type Doll, type DollPart } from '../../../../packages/mesh/test/doll';
import { everyColour } from './everyColour';
import { mixedIn, planAt, planTake, type MixedArea, type ShapeItem, type ShapePlan } from './shapeLevels';
import { shapeFigure, type ShapeFigure } from './shapePlan';

type Rgb = [number, number, number];
const GREEN: Rgb = [40, 150, 60], sizes = D.shapeParts.every;
let doll: Doll, plan: ShapePlan, usual: ShapeFigure, items: ShapeItem[], painted: Map<string, number[]>;

const mid = ({ mesh: { positions: p, indices: x } }: Doll, t: number): Rgb => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Rgb;
const is = (t: number, ...q: DollPart[]): boolean => q.includes(DOLL_PARTS[doll.truth[t]!]!);
const skin = (on: ArrayLike<number>): number => { let a = 0; for (let t = 0; t < on.length; t++) if (on[t]) a += triangleArea(doll.mesh.positions, doll.mesh.indices, t); return a; };
/** Paints what `take` says of a part and keeps it by name. */
const paint = (name: string, rgb: Rgb, take: (t: number, m: Rgb) => boolean): void => {
  const ts: number[] = [];
  for (let t = 0; t < doll.truth.length; t++) if (take(t, mid(doll, t))) { ts.push(t); doll.rgb.set(rgb, 3 * t); }
  expect(ts.length, name).toBeGreaterThan(0);
  painted.set(name, ts);
};
/** The place on a part that is furthest to the front. */
const frontOf = (part: DollPart, may: (m: Rgb) => boolean = () => true): Rgb => { let best: Rgb = [0, Infinity, 0]; for (let t = 0; t < doll.truth.length; t++) if (is(t, part)) { const m = mid(doll, t); if (may(m) && m[1] < best[1]) best = m; } return best; };
const near = (a: Rgb, b: Rgb, r: number): boolean => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < r;
const list = (l: readonly ShapeItem[], off: readonly number[] = []) => l.map((i, k) => ({ object: i.object, off: off.includes(k) }));
/** The part that has most of a painted patch: its place in the list, -1 for the body. */
const holder = (name: string, l: readonly ShapeItem[]): number => { const ts = painted.get(name)!; return l.findIndex((i) => { const on = unpackChoice(doll.mesh, i.object); return ts.filter((t) => on[t]).length > ts.length / 2; }); };
const greenOn = (m: readonly MixedArea[], on: number): MixedArea[] => m.filter((a) => a.on === on && a.rgb[1] > a.rgb[0] + 40 && a.rgb[1] > a.rgb[2] + 40);

beforeAll(async () => {
  doll = makeDoll(await loadEngine(), 'tall', { edgeMm: 0.9 });
  painted = new Map();
  const heights = Array.from(doll.truth, (_, t) => t).filter((t) => is(t, 'skirt')).map((t) => mid(doll, t)[2]), low = Math.min(...heights), high = Math.max(...heights), at = (share: number): Rgb => frontOf('skirt', (m) => Math.abs(m[2] - (low + share * (high - low))) < 2 && Math.abs(m[0]) < 2);
  const patch = at(0.35), dot = at(0.7);
  paint('patch', GREEN, (t, m) => is(t, 'skirt') && near(m, patch, 7));
  paint('dot', GREEN, (t, m) => is(t, 'skirt') && near(m, dot, 1.7));
  const palette = paletteOf(doll.mesh, doll.rgb, D.filaments.most, D.manyColours.paletteOne), colours = palette.colours.map((c) => c.rgb), of = withoutSpecks(doll.mesh, palette.of, D.project.leastPatchMm2), own = (t: number): Rgb => [doll.rgb[3 * t]!, doll.rgb[3 * t + 1]!, doll.rgb[3 * t + 2]!];
  const beside = Int32Array.from(neighboursOf(doll.mesh.indices, doll.mesh.positions.length / 3)), fine = figureParts(doll.mesh, of, colours, own, D.manyColours, beside)!;
  usual = shapeFigure(doll.mesh, beside, fine, colours, own, [0, -1, 0], D.shapeParts, D.manyColours);
  const figure = everyColour(doll.mesh, beside, usual, colours, sizes, D.shapeParts, D.manyColours);
  plan = { figure, mesh: doll.mesh, shown: doll.mesh, shownOf: () => figure.of, colours, pack: (on) => packChoice(doll.mesh, on), connector: () => 'peg', sizes: D.shapeParts, groove: D.manyColours.groove, many: D.manyColours, made: new Map(), pieces: new Map() };
  items = planAt(plan, figure.natural).items;
}, 240_000);

describe('every colour its own part', () => {
  it('takes a patch of another colour off, exactly as painted, and says by its name what it lies on', () => {
    const k = holder('patch', items), on = unpackChoice(doll.mesh, items[k]!.object), ts = painted.get('patch')!, inside = Uint8Array.from(on, () => 0);
    expect(k).toBeGreaterThanOrEqual(0);
    for (const t of ts) inside[t] = 1;
    expect(skin(on) / skin(inside)).toBeCloseTo(1, 1);
    expect(items[k]!.name).toMatch(/green/i);
  });
  it('leaves a dot too small to hold where it is, and lists it with its size', () => {
    const on = holder('dot', items), mixed = greenOn(mixedIn(plan, list(items)), on);
    expect(items[on]?.name ?? '').not.toMatch(/green/i);
    expect(mixed).toHaveLength(1);
    expect(mixed[0]!.why).toBe('small');
    expect(mixed[0]!.sizeMm).toBeLessThan(sizes.holdMm);
    expect(mixed[0]!.pieces.length).toBeGreaterThan(0);
  });
  it('keeps the usual parts and their names, the eyes whole with all their colours', () => {
    const before = planAt({ ...plan, figure: usual, made: new Map(), pieces: new Map() }, usual.natural).items.map((i) => i.name), now = items.map((i) => i.name);
    for (const n of ['Hair', 'Face', 'Left eye', 'Right eye', 'Left sleeve', 'Right sleeve']) { expect(before).toContain(n); expect(now).toContain(n); }
    expect(new Set(now).size).toBe(now.length);
  });
  it('says of every part what other colour it has: nothing stays silently', () => {
    const mixed = mixedIn(plan, list(items)), left = new Uint8Array(doll.truth.length).fill(1), { figure } = plan;
    [...items.map((i) => unpackChoice(doll.mesh, i.object)), null].forEach((on, k) => {
      const by = new Map<number, number>();
      for (let t = 0; t < left.length; t++) if (left[t] && (!on || on[t])) { left[t] = 0; by.set(figure.paint[t]!, (by.get(figure.paint[t]!) ?? 0) + triangleArea(doll.mesh.positions, doll.mesh.indices, t)); }
      const others = [...by.values()].sort((a, b) => b - a).slice(1).reduce((a, b) => a + b, 0), said = mixed.filter((m) => m.on === (on ? k : -1)).reduce((a, m) => a + m.mm2, 0);
      expect(others - said, items[k]?.name ?? 'body').toBeLessThan(3 * sizes.speckMm2);
    });
  });
  it('takes what stayed off all the same when asked, and then no longer lists it', () => {
    const on = holder('dot', items), [area] = greenOn(mixedIn(plan, list(items)), on), took = planTake(plan, area!.pieces, list(items), on)!, at = on < 0 ? items.length : on, next = [...items.slice(0, at), took, ...items.slice(at)];
    expect(holder('dot', next)).toBe(at);
    expect(greenOn(mixedIn(plan, list(next)), on < 0 ? -1 : on + 1)).toHaveLength(0);
  });
  it('takes only what is seen on the part it was asked for, and nothing of its neighbour', () => {
    // A line through the patch: one half of it is on a part of its own by now, which may be locked.
    const k = holder('patch', items), patch = unpackChoice(doll.mesh, items[k]!.object), pieces = [...new Set(painted.get('patch')!.map((t) => plan.figure.of[t]!))], x = painted.get('patch')!.reduce((s, t) => s + mid(doll, t)[0], 0) / painted.get('patch')!.length;
    const half = packChoice(doll.mesh, Uint8Array.from(patch, (v, t) => Number(v && mid(doll, t)[0] < x))), had = [{ object: half, off: false }, ...list(items)], took = planTake(plan, pieces, had, k + 1)!;
    const got = unpackChoice(doll.mesh, took.object), his = unpackChoice(doll.mesh, half);
    expect(skin(got)).toBeGreaterThan(10);
    expect(got.some((v, t) => v && his[t])).toBe(false);
    // Nothing of it is on the body.
    expect(planTake(plan, pieces, had, -1)).toBeNull();
  });
  it('lists the colour of a part that is not ticked on the part it goes back to', () => {
    const k = holder('patch', items), mixed = mixedIn(plan, list(items, [k])), green = mixed.filter((m) => m.on !== k && greenOn([m], m.on).length && m.mm2 > 50);
    expect(green).toHaveLength(1);
    expect(green[0]!.why).toBe('fewer');
  });
  it('leaves the usual plan as it is', () => {
    expect(usual.every).toBeUndefined();
    expect(mixedIn({ ...plan, figure: usual }, list(items))).toEqual([]);
  });
});
