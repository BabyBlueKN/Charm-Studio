/** One plain figure in many colors: the plan finds each of its things whichever of them are alike in color, and a small painted mouth. */
import { beforeAll, describe, expect, it } from 'vitest';
import { figureParts, loadEngine, paletteOf, severalColours, unpackChoice, packChoice, withoutShades, withoutSpecks } from '@charm-studio/mesh';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { inColors, makeSimple, SIMPLE_LOOKS, SIMPLE_PARTS, type Colors, type SimpleFigure, type SimplePart } from '../../../../packages/mesh/test/simpleFigure';
import { planAt } from './shapeLevels';
import { shapeFigure } from './shapePlan';

let one: SimpleFigure;
beforeAll(async () => { one = makeSimple(await loadEngine()); }, 120_000);

const paintOf = (rgb: Uint8Array) => { const pal = paletteOf(one.mesh, rgb, D.filaments.most, D.manyColours.paletteOne); return { colours: pal.colours.map((c) => c.rgb), palette: withoutSpecks(one.mesh, pal.of, D.project.leastPatchMm2), own: (t: number): [number, number, number] => [rgb[3 * t]!, rgb[3 * t + 1]!, rgb[3 * t + 2]!] }; };
function planIn(colors: Colors) {
  const { mesh, near } = one, { colours, palette, own } = paintOf(inColors(one, colors)), fine = figureParts(mesh, palette, colours, own, D.manyColours, near);
  if (!fine) return null;
  const figure = shapeFigure(mesh, near, fine, colours, own, [0, -1, 0], D.shapeParts, D.manyColours);
  return planAt({ figure, mesh, shown: mesh, shownOf: () => figure.of, colours, pack: (on) => packChoice(mesh, on), connector: () => 'peg', sizes: D.shapeParts, groove: D.manyColours.groove, many: D.manyColours, made: new Map(), pieces: new Map() }, figure.natural).items.map((i) => ({ name: i.name, on: unpackChoice(mesh, i.object) }));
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
