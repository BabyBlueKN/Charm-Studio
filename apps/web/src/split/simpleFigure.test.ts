/** One plain figure in many colors: the plan finds each of its things whichever of them are alike in color, and a small painted mouth. */
import { beforeAll, describe, expect, it } from 'vitest';
import { figureParts, loadEngine, paletteOf, severalColours, triangleArea, unpackChoice, packChoice, withoutShades, withoutSpecks } from '@charm-studio/mesh';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { inColors, makeSimple, SIMPLE_LOOKS, SIMPLE_PARTS, type Colors, type SimpleFigure, type SimplePart } from '../../../../packages/mesh/test/simpleFigure';
import { planAt } from './shapeLevels';
import { shapeFigure } from './shapePlan';

let one: SimpleFigure;
beforeAll(async () => { one = makeSimple(await loadEngine()); }, 120_000);

const paintOf = (rgb: Uint8Array, fig = one) => { const pal = paletteOf(fig.mesh, rgb, D.filaments.most, D.manyColours.paletteOne); return { colours: pal.colours.map((c) => c.rgb), palette: withoutSpecks(fig.mesh, pal.of, D.project.leastPatchMm2), own: (t: number): [number, number, number] => [rgb[3 * t]!, rgb[3 * t + 1]!, rgb[3 * t + 2]!] }; };
/** The plan of a figure in these colors, of as many parts as asked for; without a number, as many as it has by nature. */
function planIn(colors: Colors, fig = one, count?: number) {
  const { mesh, near } = fig, { colours, palette, own } = paintOf(inColors(fig, colors), fig), fine = figureParts(mesh, palette, colours, own, D.manyColours, near);
  if (!fine) return null;
  const figure = shapeFigure(mesh, near, fine, colours, own, [0, -1, 0], D.shapeParts, D.manyColours);
  return planAt({ figure, mesh, shown: mesh, shownOf: () => figure.of, colours, pack: (on) => packChoice(mesh, on), connector: () => 'peg', sizes: D.shapeParts, groove: D.manyColours.groove, many: D.manyColours, made: new Map(), pieces: new Map() }, count ?? figure.natural).items.map((i) => ({ name: i.name, on: unpackChoice(mesh, i.object) }));
}
const sum = (may: (t: number) => boolean): number => one.area.reduce((s, a, t) => s + (may(t) ? a : 0), 0);

describe.each(Object.entries(SIMPLE_LOOKS))('a plain figure, %s', (_, colors) => {
  it('comes apart into its things with no click', () => {
    const items = planIn(colors)!;
    expect(items).not.toBeNull();
    // The trousers are what stays. Things that do not touch each other, two hands or two ears, may be parts of their own.
    const has = (on: ArrayLike<number>, k: number): number => sum((t) => one.truth[t] === k && !!on[t]), rest = Uint8Array.from(one.truth, (_, t) => Number(!items.some((i) => i.on[t])));
    for (const [part, names] of [['hair', /^Hair$/], ['face', /^(Face|Left ear|Right ear)$/], ['mouth', /^Mouth$/], ['hands', /^(Hands|Left hand|Right hand)$/], ['shoes', /^(Shoes|Left foot|Right foot)$/], ['shirt', colors.shirt === colors.trousers ? null : /^Shirt$/]] as [SimplePart, RegExp | null][]) {
      if (!names) continue;
      const k = SIMPLE_PARTS.indexOf(part), its = items.filter((i) => names.test(i.name)), on = one.truth.map((_, t) => Number(its.some((i) => i.on[t]))), lies = items.filter((i) => !its.includes(i) && /^(Mouth|Left ear|Right ear)$/.test(i.name)), mine = has(on, k);
      expect(mine / sum((t) => one.truth[t] === k), `${part} in ${items.map((i) => i.name).join()}`).toBeGreaterThan(0.85);
      expect(mine / sum((t) => !!on[t] && !lies.some((i) => i.on[t])), `${part}, what else is in it`).toBeGreaterThan(0.9);
    }
    const legs = SIMPLE_PARTS.indexOf('trousers');
    expect(has(rest, legs) / sum((t) => one.truth[t] === legs), 'trousers in the body').toBeGreaterThan(0.9);
  }, 60_000);
});

it('a figure of one body color is none of several colors, upright, lying on its back or with a belly and eyes of another', () => {
  const plain = [250, 140, 60] as const, belly = [250, 225, 150] as const, black = [30, 30, 35] as const, { mesh, near } = one;
  for (const colors of [
    { trousers: plain, shoes: plain, shirt: plain, hands: plain, face: plain, hair: plain, mouth: black },
    { trousers: plain, shoes: belly, shirt: belly, hands: belly, face: plain, hair: plain, mouth: black },
  ]) for (const lying of [false, true]) {
    const p = mesh.positions, turned = { ...mesh, positions: lying ? Float32Array.from(p, (_, i) => (i % 3 === 0 ? p[i]! : i % 3 === 1 ? p[i + 1]! : -p[i - 1]!)) : p }, { colours, palette, own } = paintOf(inColors(one, colors));
    expect(severalColours(turned, withoutShades(mesh, palette, colours, D.manyColours, own, near), D.manyColours, near), `${lying ? 'lying' : 'upright'}`).toBe(false);
  }
});

it('a body that lies on its shell is no hair, and the rim of the shell round it no face', async () => {
  const { Manifold: M, CrossSection } = await loadEngine();
  // A blue body with a head and two legs; on its back (+y) a brown dome with a cream bead round it. Turned so that it lies on the dome.
  const bead = CrossSection.circle(6, 24).translate([31, 0]).revolve(72).rotate([90, 0, 0]).translate([0, 8, 0]), dome = M.sphere(30, 72).scale([1, 0.75, 1]).trimByPlane([0, 1, 0], 0).translate([0, 8, 0]);
  const legs = [-1, 1].map((s) => M.cylinder(30, 7, 7, 32).rotate([180, 0, 0]).translate([12 * s, -9, -20]));
  const g = M.union([M.sphere(1, 72).scale([29, 22, 32]), M.sphere(18, 64).translate([0, -6, 46]), dome, bead, ...legs]).refineToLength(3).rotate([-90, 0, 0]).getMesh();
  const mesh = { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }, { positions: p, indices: x } = mesh, mm2 = [0, 0, 0];
  const paint = Uint8Array.from({ length: x.length / 3 }, (_, t) => {
    const [u, v, z] = [0, 1, 2].map((k) => [0, 1, 2].reduce((sum, j) => sum + p[3 * x[3 * t + j]! + k]!, 0) / 3) as [number, number, number], c = Math.hypot(Math.hypot(u, v) - 31, z + 8) < 6.2 ? 1 : z < -8 && Math.hypot(u, v) < 30 ? 2 : 0;
    mm2[c]! += triangleArea(p, x, t);
    return c;
  });
  // As large beside the body as a face is beside hair.
  expect(mm2[1]! / mm2[0]!).toBeGreaterThan(D.manyColours.faceShare);
  expect(mm2[0]! / mm2.reduce((sum, v) => sum + v, 0)).toBeGreaterThan(D.manyColours.mostHair);
  expect(severalColours(mesh, paint, D.manyColours)).toBe(false);
});

it('shoes of the color of the trousers come off alone, with nothing that was cut out of the trousers', async () => {
  const fig = makeSimple(await loadEngine(), { tail: true }), shoes = SIMPLE_PARTS.indexOf('shoes'), legs = SIMPLE_PARTS.indexOf('trousers');
  for (const count of [6, 8, 10]) {
    const its = planIn(SIMPLE_LOOKS['hair, trousers and shoes alike']!, fig, count)!.filter((i) => /^(Shoes|Left foot|Right foot)$/.test(i.name)), on = fig.truth.map((_, t) => Number(its.some((i) => i.on[t])));
    const mm2 = (k: number, all = false): number => fig.area.reduce((sum, a, t) => sum + (fig.truth[t] === k && (all || on[t]) ? a : 0), 0);
    expect(its.length, `${count} parts`).toBeGreaterThan(0);
    expect(mm2(shoes) / mm2(shoes, true), `${count} parts, the shoes`).toBeGreaterThan(0.85);
    expect(mm2(legs) / (mm2(shoes) + mm2(legs)), `${count} parts, trousers in them`).toBeLessThan(0.1);
    // In one place.
    const start = on.indexOf(1), seen = new Uint8Array(on.length), list = [start];
    seen[start] = 1;
    for (const t of list) for (let k = 0; k < 3; k++) { const o = fig.near[3 * t + k]!; if (o >= 0 && on[o] && !seen[o]) { seen[o] = 1; list.push(o); } }
    expect(list.length, `${count} parts, one place`).toBe(on.reduce((sum, v) => sum + v, 0));
  }
}, 120_000);
