import { describe, expect, it } from 'vitest';
import { plainSpools } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { mergeVendors } from '@charm-studio/catalog';
import { vendorData } from '@charm-studio/catalog/vendors';
import { splitterDefaults } from '@charm-studio/defaults';
import { likeness, matchColour, nextToJoin, planInks, sameSpool, spoolFor, spoolsToPrint, toBuy, unchosen, type PaintWay } from './spools';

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
  it('does not mix another material into a PLA figure, and never takes PETG by itself', () => {
    const spool = (type: string, hex: string) => cat.filaments.flatMap((f) => (f.type === type ? f.colours.filter((c) => c.hex[0] === hex).map((c) => ({ productId: f.id, colour: c.name })) : []))[0]!;
    const pla = spool('PLA', '#000000'), petg = spool('PETG', '#000000');
    expect(planInks(['#000000'], [petg, pla], cat, null)[0]!.own!.spool.type).toBe('PLA');
    // Only PETG at home: PLA to buy is said instead. Chosen by hand it is taken.
    const [alone] = planInks(['#000000'], [petg], cat, null);
    expect(alone).toMatchObject({ own: null, has: false });
    expect([spoolFor(alone!)!, ...alone!.others!].map((m) => m.spool.type).every((t) => t === 'PLA')).toBe(true);
    expect(spoolFor(planInks(['#000000'], [petg], cat, null, { '#000000': petg })[0]!)!.spool.type).toBe('PETG');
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

describe('painting with filaments', () => {
  const brands = mergeVendors(cat, vendorData), D = splitterDefaults.filaments;
  const all = (bambu: boolean): PaintWay => ({ from: 'all', bambu, auto: true }), mine = (auto = true, bambu = true): PaintWay => ({ from: 'mine', bambu, auto });
  const made = (vendor: string, hex: string, colour = hex) => ({ productId: vendor, vendor, product: `${vendor} PLA`, type: 'PLA', finish: 'Standard', colour, code: '', hex });
  const as = (s: { productId: string; colour: string }) => ({ productId: s.productId, colour: s.colour });

  it('gives the best match and three others, all plain PLA', () => {
    for (const hex of ['#d08a3c', '#7b2f9a', '#e8c4a8', '#204080']) {
      const [p] = planInks([hex], [], brands, null, {}, all(false)), best = spoolFor(p!)!;
      expect(p!.others).toHaveLength(D.paint.more);
      for (const m of [best, ...p!.others!]) { expect(m.spool.type).toBe('PLA'); expect(D.paint.finishes).toContain(m.spool.finish); }
      expect(p!.others!.every((m) => m.distance + D.paint.silkCosts >= best.distance)).toBe(true);
      expect(new Set([best, ...p!.others!].map((m) => `${m.spool.productId} ${m.spool.colour}`)).size).toBe(4);
    }
  });
  it('never offers a spool of several colours, or a speckled one, for one colour', () => {
    // The codes the catalogue gives for two of them: a teal that is green and blue in turns, and a marbled light one.
    const hexes = ['#145b6d', '#c4e1d3', ...brands.filaments.filter((f) => f.vendor !== D.brand && f.type === 'PLA').flatMap((f) => f.colours.filter((c) => /[+&]|rainbow|marble/i.test(c.name)).map((c) => c.hex[0]!.slice(0, 7)))];
    expect(hexes.length).toBeGreaterThan(20);
    for (const p of planInks(hexes, [], brands, null, {}, all(false))) for (const m of [spoolFor(p)!, ...p.others!]) {
      expect(m.spool.colour).not.toMatch(/[+&]/);
      expect(`${m.spool.product} ${m.spool.colour}`).not.toMatch(/rainbow|marble|magic/i);
    }
  });
  it('puts Bambu first as long as it is close enough, and shows another brand that is much closer', () => {
    const bambu = made(D.brand, '#c02020'), near = made('Other', '#ff0000'), like = made('Other', '#c82424');
    expect(matchColour('#ff0000', [bambu, near], false).list[0]!.spool).toBe(near);
    const far = matchColour('#ff0000', [bambu, near], true);
    // This red is much too dark: then the brand does not count.
    expect(far.list[0]!.spool).toBe(near);
    const close = matchColour('#d42828', [bambu, near, like], true);
    expect(close.list[0]!.spool).toBe(bambu);
    expect(close.closer).toBeUndefined();
    const right = made('Other', '#d42828'), much = matchColour('#d42828', [made(D.brand, '#b81c1c'), right], true);
    expect(much.list.map((m) => m.spool.vendor)).toEqual([D.brand, 'Other']);
    expect(much.closer!.spool).toBe(right);
  });
  it('takes a shiny one only when its colour is clearly nearer than that of a plain one', () => {
    const shiny = (hex: string) => ({ ...made(D.brand, hex), finish: 'Silk', colour: `silk ${hex}` }), skin = '#fbc9bd', plain = made(D.brand, '#f7ced7');
    // Hardly nearer: the plain one. The shiny one is the next choice.
    expect(matchColour(skin, [shiny('#f7ada6'), plain], true).list.map((m) => m.spool.finish)).toEqual([plain.finish, 'Silk']);
    expect(matchColour(skin, [shiny(skin), plain], true).list[0]!.spool.finish).toBe('Silk');
  });
  it('keeps a red red and a blue blue, and takes the usual kinds of PLA when they are about as close', () => {
    const best = (hex: string) => spoolFor(planInks([hex], [], cat, null, {}, { from: 'all', bambu: true, auto: true })[0]!)!.spool;
    for (const red of ['#ef1f2b', '#e81a26', '#ff3030']) expect(best(red).colour).toMatch(/red/i);
    for (const blue of ['#2040c0', '#0040ff']) expect(best(blue).colour).toMatch(/blue/i);
    // A less usual kind only where its colour is clearly nearer: this blue.
    const lite = made(D.brand, '#0c4fa0'), usual = { ...made(D.brand, '#0a4c9a'), product: D.products[0]! }, other = { ...lite, product: D.paint.alsoOurs[1]!, colour: 'other' };
    expect(matchColour('#0c4fa0', [other, usual], true).list[0]!.spool).toBe(usual);
    expect(matchColour('#0c4fa0', [other, { ...usual, hex: '#0a2989' }], true).list[0]!.spool).toBe(other);
    // Of what is there already the kind does not matter, and no grey stands for a strong colour while there is one of its hue.
    expect(matchColour('#ff00ff', [{ ...usual, hex: '#a6a9aa' }, { ...usual, hex: '#ec008c' }], true).list[0]!.spool.hex).toBe('#ec008c');
  });
  it('knows all plain PLA of Bambu Lab, so that light skin finds a skin colour', () => {
    for (const name of [...D.products, ...D.paint.alsoOurs]) expect(cat.filaments.some((f) => f.name === name), name).toBe(true);
    const best = spoolFor(planInks(['#fbc9bd'], [], cat, null, {}, { from: 'all', bambu: true, auto: true })[0]!)!;
    expect(best.distance).toBeLessThanOrEqual(D.close);
    expect(best.spool.finish).not.toBe('Silk');
  });
  it('says how close a filament is in plain words', () => {
    const say = (hex: string, other: string) => likeness(hex, matchColour(hex, [made('x', other)], false).list[0]!);
    expect(say('#808080', '#818181')).toBe('very close');
    expect(say('#808080', '#6a6a6a')).toBe('a bit darker');
    expect(say('#808080', '#202020')).toBe('much darker');
    expect(say('#808080', '#f0f0f0')).toBe('much lighter');
    expect(say('#c04040', '#a87070')).toMatch(/paler$/);
    expect(say('#4040c0', '#c04040')).toMatch(/^much/);
  });
  it('never puts another filament in the place of one that is not in the list any more', () => {
    const red = of('Bambu PLA Basic', 3);
    for (const way of [null, mine(), all(true)]) {
      const plan = planInks([red.hex, '#ffffff'], [as(red)], brands, null, { [red.hex]: { productId: 'v:gone/pla', colour: 'Old Red' } }, way);
      expect(plan[0]).toMatchObject({ gone: 'Old Red', has: false, buy: [] });
      expect(spoolFor(plan[0]!)).toBeUndefined();
      expect(plan[0]!.others!.length).toBeGreaterThan(0);
      expect(spoolsToPrint(plan).to[0]).toBe(0);
      expect(unchosen(plan)).toEqual([0]);
    }
    // The kind is still there, only the colour is not: then both are named.
    expect(planInks([red.hex], [], brands, null, { [red.hex]: { productId: red.productId, colour: 'Old Red' } })[0]!.gone).toBe('Bambu PLA Basic Old Red');
  });
  it('matches by itself with spools of one plain colour only, also out of those at home', () => {
    const two = { productId: 'GFA00', colour: 'Arctic Whisper' }, hex = '#9CDBD9', plain = of('Bambu PLA Basic', 3);
    expect(cat.filaments.find((f) => f.id === two.productId)!.colours.find((c) => c.name === two.colour)!.hex.length).toBeGreaterThan(1);
    const [p] = planInks([hex], [two, as(plain)], brands, null, {}, mine());
    expect(p!.own!.spool.colour).toBe(plain.colour);
    expect([spoolFor(p!)!, ...p!.others!].some((m) => m.spool.colour === two.colour)).toBe(false);
    // By hand it can be had.
    expect(spoolFor(planInks([hex], [two], brands, null, { [hex]: two }, mine())[0]!)!.spool.colour).toBe(two.colour);
  });
  it('matches by itself with no plastic that wants other settings beside plain PLA, neither out of all nor of those at home', () => {
    const special = plainSpools(brands.filaments.filter((f) => /HT-PLA|LW-PLA|Tough Pro|PLA-CF|PLA-GF|PLA CF|Carbon|Wood|Glow|Luminous|Aero|PLA Air/i.test(f.name))), plain = of('Bambu PLA Basic', 3);
    expect(new Set(special.map((s) => s.product)).size).toBeGreaterThan(20);
    const hexes = [...new Set(special.map((s) => s.hex))], names = new Set(special.map((s) => s.product));
    for (const way of [mine(), { ...mine(), from: 'all' as const, bambu: false }]) for (const p of planInks(hexes, [as(plain), ...special.map(as)], brands, null, {}, way)) {
      expect([p.own, ...p.buy, ...p.others!].flatMap((m) => (m && names.has(m.spool.product) ? [m.spool.product] : []))).toEqual([]);
    }
    // By hand each of them can be had.
    const s = special.find((x) => x.product === 'Polymaker HT-PLA')!;
    expect(spoolFor(planInks([s.hex], [], brands, null, { [s.hex]: as(s) }, mine())[0]!)!.spool).toMatchObject(as(s));
  });
  it('takes the nearest at home, and says what to buy when nothing at home is close enough', () => {
    const red = of('Bambu PLA Basic', 3), have = [as(red)], wish = '#20a040';
    const [a, b] = planInks([red.hex, wish], have, brands, null, {}, mine());
    expect(a).toMatchObject({ has: true, buy: [], own: { spool: as(red) } });
    expect(b).toMatchObject({ has: false, own: { spool: as(red) } });
    expect(b!.buy[0]!.spool.vendor).toBe(D.brand);
    expect(toBuy([a!, b!])).toHaveLength(1);
  });
  it('works with an empty inventory', () => {
    const [p] = planInks(['#ffffff'], [], brands, null, {}, mine());
    expect(p).toMatchObject({ own: null, has: false, others: [] });
    expect(p!.buy.length).toBeGreaterThan(0);
  });
  it('leaves the choice open without automatic matching, and keeps what was chosen by hand with it', () => {
    const [red, green] = [of('Bambu PLA Basic', 3), of('Bambu PLA Basic', 5)], have = [as(red), as(green)];
    // The nearest is offered, but nothing prints with it until somebody says so.
    const plan = planInks([red.hex, green.hex], have, brands, null, { [green.hex]: as(green) }, mine(false));
    expect(plan[0]).toMatchObject({ open: true, has: false, buy: [], own: { spool: as(red) } });
    expect(spoolFor(plan[0]!)).toBeUndefined();
    expect(spoolsToPrint(plan)).toMatchObject({ spools: [as(green)], to: [0, 1] });
    expect(toBuy(plan)).toEqual([]);
    expect(unchosen(plan)).toEqual([0]);
    expect(unchosen(plan, [red.hex])).toEqual([]);
    for (const way of [mine(), mine(false), all(true), all(false)]) {
      const [p] = planInks([red.hex], have, brands, null, { [red.hex]: as(green) }, way);
      expect(p).toMatchObject({ chosen: true, has: true, own: { spool: as(green) } });
      expect(p!.open).toBeUndefined();
      expect(p!.others!.some((m) => m.spool.productId === green.productId && m.spool.colour === green.colour)).toBe(false);
    }
  });
  it('tells which colours end on one filament, and which two would be joined next', () => {
    const [white, black] = [all0('#ffffff'), all0('#000000')], have = [as(white), as(black)], plan = planInks(['#ffffff', '#fafafa', '#000000'], have, brands, null, {}, mine());
    expect(sameSpool(plan)).toEqual([[0, 1]]);
    const next = nextToJoin(plan, [], [0.5, 0.1, 0.4])!;
    expect(next).toMatchObject({ from: as(black), into: as(white), hexes: ['#000000'] });
    expect(nextToJoin(plan.slice(0, 2), [], [0.5, 0.5])).toBeNull();
  });
});
function all0(hex: string) { return all.find((s) => s.hex.toLowerCase() === hex && s.type === 'PLA' && s.finish === 'Standard')!; }

it('checks the colour cutoff before the finish penalty and never buys owned stock', () => {
  const filaments = ['Bambu PLA Basic', 'Bambu PLA Silk'].map((name, i) => {
    const f = cat.filaments.find((p) => p.name === name)!;
    return { ...f, colours: [{ ...f.colours[0]!, hex: [i ? '#888888' : '#8A8A8A'] }] };
  });
  const plan = planInks(['#707070', '#101010'], plainSpools(filaments), { ...cat, filaments }, null);
  expect(plan[0]).toMatchObject({ has: true, own: { spool: { finish: 'Silk' } } });
  expect(toBuy(plan)).toEqual([]);
});
