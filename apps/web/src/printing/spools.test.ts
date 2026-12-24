import { describe, expect, it } from 'vitest';
import { plainSpools } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { planInks, spoolsToPrint, toBuy } from './spools';

const all = plainSpools(cat.filaments), of = (product: string, i = 0) => all.filter((s) => s.product === product)[i]!;

describe('spools at hand', () => {
  it('takes the spool at hand when it is near enough, and else says what to buy', () => {
    const have = of('Bambu PLA Matte', 2), other = all.find((s) => s.product === 'Bambu PLA Basic' && s.hex !== have.hex && planInks([s.hex], [have], cat, null)[0]!.has === false)!;
    const [a, b] = planInks([have.hex, other.hex], [have], cat, null);
    expect(a).toMatchObject({ has: true, buy: [], own: { distance: 0, spool: { colour: have.colour } } });
    expect(b!.has).toBe(false);
    expect(b!.buy[0]!.distance).toBe(0);
    expect(toBuy([a!, b!, b!])).toHaveLength(1);
  });
  it('keeps to the finish that is wanted, also for what is at hand', () => {
    const silk = of('Bambu PLA Silk'), plan = planInks([silk.hex], [silk], cat, 'Matte')[0]!;
    expect(plan.own).toBeNull();
    expect(plan.buy.every((m) => m.spool.finish === 'Matte')).toBe(true);
    expect(planInks([silk.hex], [silk], cat, 'Silk')[0]!.has).toBe(true);
    // Special ones such as marble or wood are only suggested when they are at hand.
    expect(planInks(all.map((s) => s.hex), [], cat, null).every((p) => p.buy.every((m) => ['Standard', 'Matte', 'Silk'].includes(m.spool.finish)))).toBe(true);
  });
  it('does not mix another material into a PLA figure, unless there is no PLA', () => {
    const spool = (type: string, hex: string) => cat.filaments.flatMap((f) => (f.type === type ? f.colours.filter((c) => c.hex[0] === hex).map((c) => ({ productId: f.id, colour: c.name })) : []))[0]!;
    const pla = spool('PLA', '#000000'), petg = spool('PETG', '#000000');
    expect(planInks(['#000000'], [petg, pla], cat, null)[0]!.own!.spool.type).toBe('PLA');
    expect(planInks(['#000000'], [petg], cat, null)[0]!.own!.spool.type).toBe('PETG');
  });
  it('gives each colour one of the spools to print with, and a colour that is not needed the nearest of them', () => {
    const plan = planInks(['#ffffff', '#000000', '#101010'], [], cat, null), { spools, to } = spoolsToPrint(plan, ['#101010']);
    expect(to).toEqual([1, 2, 2]);
    expect(spools).toEqual([plan[0]!.buy[0]!.spool, plan[1]!.buy[0]!.spool]);
  });
  it('takes the filament that was chosen, and keeps the nearest at home in view when that one is missing', () => {
    const have = of('Bambu PLA Matte', 2), want = of('Bambu PLA Basic', 1), as = (s: typeof have) => ({ productId: s.productId, colour: s.colour });
    expect(planInks([want.hex], [have], cat, null, { [want.hex]: as(have) })[0]).toMatchObject({ has: true, buy: [], own: { spool: { colour: have.colour } }, chosen: true });
    const missing = planInks([have.hex], [have], cat, null, { [have.hex]: as(want) })[0]!;
    expect(missing).toMatchObject({ has: false, own: { spool: { colour: have.colour } }, buy: [{ spool: { colour: want.colour } }], chosen: true });
    expect(spoolsToPrint([missing], []).spools[0]).toMatchObject(as(want));
  });
  it('leaves out a spool that the catalogue does not know', () => {
    expect(planInks(['#ff0000'], [{ productId: 'gone', colour: 'Red' }], cat, null)[0]!.own).toBeNull();
  });
});
