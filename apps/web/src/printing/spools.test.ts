import { describe, expect, it } from 'vitest';
import { plainSpools } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { parseSpools, planInks, toBuy } from './spools';

const all = plainSpools(cat.filaments), of = (product: string, i = 0) => all.filter((s) => s.product === product)[i]!;

describe('spools at hand', () => {
  it('reads what was kept, without doubles, and survives broken storage', () => {
    expect(parseSpools('{broken')).toEqual([]);
    expect(parseSpools('{}')).toEqual([]);
    expect(parseSpools(null)).toEqual([]);
    expect(parseSpools('[null,3,{"productId":"GFA00"},{"productId":"GFA00","colour":"Red","x":1},{"productId":"GFA00","colour":"Red"}]')).toEqual([{ productId: 'GFA00', colour: 'Red' }]);
  });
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
  it('leaves out a spool that the catalogue does not know', () => {
    expect(planInks(['#ff0000'], [{ productId: 'gone', colour: 'Red' }], cat, null)[0]!.own).toBeNull();
  });
});
