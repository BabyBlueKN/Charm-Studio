/** Which cut of a whole part taken off by hand is kept (`weighed`): the cuts are made up here, so that only the choice is looked at. */
import { expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { seamOf, weighed, type WayAsk, type Weight } from './weighed';

const sizes = splitterDefaults.byHand, { again, others, jumpMm } = sizes;
const cut = (at: number, more: Partial<Weight> = {}): Weight => ({ at, flat: true, wrongMm2: 2, toothMm: 0.1, share: 1.05, shares: [1.05, 1.05], ...more });
/** The choice among made-up cuts: `ways` in the order they pass, `exact` what each way gives when it is cut once more. */
function choose(ways: Weight[], exact: (Weight | null)[] = [], comes?: (cut: Weight) => boolean, flatOnly = false): { kept: Weight; asks: WayAsk[] } {
  const asks: WayAsk[] = [];
  const kept = weighed(ways[0]!, (ask) => { asks.push(ask); return ask.onlyWay !== undefined ? (exact[ask.onlyWay] ?? null) : (ways.find((w) => !ask.notWays!.includes(w.at)) ?? null); }, sizes, comes, flatOnly);
  return { kept, asks };
}

it('a cut that leaves little skin on the wrong side is weighed against no other way, and is made once more along its own way with the edge of a jump found on the skins', () => {
  const first = cut(0, { wrongMm2: others.wrongMm2 }), { kept, asks } = choose([first, cut(1, { wrongMm2: 0 })]);
  expect(asks).toEqual([{ onlyWay: 0, jumpMm }]);
  expect(kept).toBe(first);
});

it('the cut made once more is kept only when it is no worse in any measure and better in one', () => {
  const first = cut(0), again2 = (more: Partial<Weight>): Weight => choose([first], [cut(0, more)]).kept;
  // Better in one measure, the others as they were.
  for (const more of [{ wrongMm2: first.wrongMm2 - 1.5 * again.mm2 }, { toothMm: first.toothMm - 1.5 * again.toothMm }, { share: first.share - 1.5 * again.share }]) expect(again2(more)).toMatchObject(more);
  // The same within what the measures are unsure of: nothing is won, the first stays.
  expect(again2({})).toBe(first);
  expect(again2({ wrongMm2: first.wrongMm2 - 0.5 * again.mm2, toothMm: first.toothMm + 0.5 * again.toothMm })).toBe(first);
  // Better in one and worse in another: never.
  expect(again2({ wrongMm2: 0, toothMm: first.toothMm + 1.5 * again.toothMm })).toBe(first);
  expect(again2({ toothMm: 0, share: first.share + 1.5 * again.share })).toBe(first);
  expect(again2({ share: 1, toothMm: 0, wrongMm2: first.wrongMm2 + 1.5 * again.mm2 })).toBe(first);
  // The seam of one side rougher and that of the other smoother, so that both together are as even as before: never. Fails when only the sum is looked at.
  expect(again2({ wrongMm2: 0, shares: [first.shares[0]! + 1.5 * again.sideShare, first.shares[1]! - 1.5 * again.sideShare] })).toBe(first);
  expect(again2({ wrongMm2: 0, shares: [first.shares[0]! + 0.5 * again.sideShare, first.shares[1]! - 1.5 * again.sideShare] })).toMatchObject({ wrongMm2: 0 });
  // A peg built in where there was a flat face is another joint: never. And a cut that cannot be made, or does not pass, is no loss.
  expect(again2({ wrongMm2: 0, flat: false })).toBe(first);
  expect(choose([first], [null]).kept).toBe(first);
});

it('the cut made once more is kept too when it leaves clearly less skin on the wrong side, whatever its seam: by the margin a further way needs', () => {
  const first = cut(0, { wrongMm2: others.wrongMm2 }), worse = { toothMm: first.toothMm + 1.5 * again.toothMm, share: first.share + 1.5 * again.share, shares: [first.shares[0]! + 1.5 * again.sideShare, first.shares[1]!] };
  const again2 = (more: Partial<Weight>): Weight => choose([first], [cut(0, { ...worse, ...more })]).kept;
  // Clearly less: kept, with a seam that is less even and has a larger tooth. Fails with the measures alone, which let no measure get worse.
  expect(again2({ wrongMm2: first.wrongMm2 - 1.5 * others.clearMm2 })).toMatchObject({ wrongMm2: first.wrongMm2 - 1.5 * others.clearMm2, ...worse });
  // A little less only: the seam decides as before, and the first cut stays.
  expect(again2({ wrongMm2: first.wrongMm2 - 0.5 * others.clearMm2 })).toBe(first);
  expect(again2({ wrongMm2: first.wrongMm2 - others.clearMm2 })).toBe(first);
  // A peg built in where there was a flat face is another joint: still never.
  expect(again2({ wrongMm2: 0, flat: false })).toBe(first);
});

it('where the first way leaves much skin on the wrong side the next ways that pass are cut too, and the one that leaves the least is cut once more', () => {
  const much = others.wrongMm2 + 4, less = others.clearMm2 + 1, ways = [cut(3, { wrongMm2: much }), cut(5, { wrongMm2: much - less }), cut(1, { wrongMm2: much - 1 }), cut(2, { wrongMm2: 0 })], { kept, asks } = choose(ways);
  // Each further way is asked for without the ways that are known, and no more than a few of them.
  expect(asks.slice(0, others.most)).toEqual([{ notWays: [3] }, { notWays: [3, 5] }].slice(0, others.most));
  expect(asks).toHaveLength(others.most + 1);
  expect(asks.at(-1)).toEqual({ onlyWay: 5, jumpMm });
  expect(kept).toBe(ways[1]);
  // The better way, cut once more and better still.
  const better = cut(5, { wrongMm2: 0 });
  expect(choose(ways, [null, null, null, null, null, better]).kept).toBe(better);
  // No other way passes: the first one stays, and is still cut once more.
  const alone = choose([ways[0]!]);
  expect(alone.asks).toEqual([{ notWays: [3] }, { onlyWay: 3, jumpMm }]);
  expect(alone.kept).toBe(ways[0]);
});

it('a further way that leaves only a little less skin on the wrong side does not take the place of the way found first', () => {
  const much = others.wrongMm2 + 4, first = cut(0, { wrongMm2: much }), near = cut(1, { wrongMm2: much - 0.5 * others.clearMm2 }), clear = cut(2, { wrongMm2: much - 1.5 * others.clearMm2 });
  // A near tie: the first way stays, and is the one cut once more. Fails without the margin: the second way was taken for one square millimetre.
  const tie = choose([first, near]);
  expect(tie.kept).toBe(first);
  expect(tie.asks.at(-1)).toEqual({ onlyWay: 0, jumpMm });
  // Clearly less: taken, also when it comes after a near tie.
  expect(choose([first, clear]).kept).toBe(clear);
  expect(choose([first, near, clear]).kept).toBe(clear);
});

it('a way with a peg built in is never taken before one with a flat face, however little skin it leaves on the wrong side', () => {
  const much = others.wrongMm2 + 4, flat = cut(0, { wrongMm2: much }), pegged = cut(1, { wrongMm2: 0, flat: false });
  expect(choose([flat, pegged]).kept).toBe(flat);
  // And a flat face found on a further way is taken before the peg of the first, with more skin on the wrong side too.
  const first = cut(0, { wrongMm2: much, flat: false }), later = cut(1, { wrongMm2: much + 5 });
  expect(choose([first, later]).kept).toBe(later);
});

it('a cut that does not come off is never taken for one that does: not a further way, and not the cut made once more', () => {
  const first = cut(0, { wrongMm2: 12 }), further = cut(1, { wrongMm2: 4 }), third = cut(2, { wrongMm2: 5 }), caught = new Set<Weight>([further]), asked: Weight[] = [];
  const comes = (one: Weight): boolean => { asked.push(one); return !caught.has(one); };
  // The further way leaves far less skin on the wrong side and catches: the first stays, and the next way that comes off is taken.
  expect(choose([first, further], [], comes).kept).toBe(first);
  expect(choose([first, further, third], [], comes).kept).toBe(third);
  // Asked of each cut that is weighed, once: also of two that are a near tie, since one of them may catch.
  asked.length = 0;
  const near = cut(1, { wrongMm2: 11 });
  expect(choose([first, near], [], comes).kept).toBe(first);
  expect([...asked].sort((a, b) => a.at - b.at)).toEqual([first, near]);
  // The cut made once more: better in every measure and it catches, so the first stays; also with clearly less skin on the wrong side.
  for (const more of [{ toothMm: 0 }, { wrongMm2: 0 }]) { const again2 = cut(0, more); caught.add(again2); expect(choose([cut(0, { wrongMm2: 6 })], [again2], comes).kept).not.toBe(again2); }
  // Where the first catches as well, nothing is lost by taking the other: the rule is as without the question.
  caught.add(first);
  expect(choose([first, further], [], comes).kept).toBe(further);
  // Nobody to ask: as before.
  expect(choose([first, further]).kept).toBe(further);
});

it('a seam that could not be measured is not taken to be even: the cut made once more is not kept for it', () => {
  // Nothing measured: without end, and not the nought that a length of nothing over nothing would give.
  expect(seamOf([])).toEqual({ share: Infinity, toothMm: Infinity });
  expect(seamOf([{ longMm: 0, smoothMm: 0, toothMm: 0 }])).toEqual({ share: Infinity, toothMm: Infinity });
  expect(seamOf([{ longMm: 21, smoothMm: 20, toothMm: 0.1 }, { longMm: 0, smoothMm: 0, toothMm: 0 }, { longMm: 11, smoothMm: 10, toothMm: 0.3 }])).toEqual({ share: 32 / 30, toothMm: 0.3 });
  const first = cut(0), none = seamOf([]), broken = cut(0, { ...none, shares: [none.share, none.share] });
  expect(choose([first], [broken]).kept).toBe(first);
  // One side alone without a measure: the same.
  expect(choose([first], [cut(0, { toothMm: 0, shares: [1, none.share] })]).kept).toBe(first);
  // Measured now where it was not before, and no more skin on the wrong side: kept. Neither measured: nothing says it is better.
  expect(choose([broken], [first]).kept).toBe(first);
  expect(choose([broken], [cut(0, { ...none, shares: [none.share, none.share] })]).kept).toBe(broken);
});

it('no second further way is cut once a flat one with next to no skin on the wrong side is taken: none could be taken for it', () => {
  const first = cut(0, { wrongMm2: 12 }), good = cut(1, { wrongMm2: others.clearMm2 }), { kept, asks } = choose([first, good, cut(2, { wrongMm2: 0 })]);
  expect(kept).toBe(good);
  expect(asks).toEqual([{ notWays: [0] }, { onlyWay: 1, jumpMm }]);
  // With a little more it is cut, as it could still be taken; and so it is after one with a peg built in.
  expect(choose([first, cut(1, { wrongMm2: others.clearMm2 + 0.1 }), cut(2, { wrongMm2: 0 })]).asks).toEqual([{ notWays: [0] }, { notWays: [0, 1] }, { onlyWay: 2, jumpMm }]);
  expect(choose([cut(0, { wrongMm2: 12, flat: false }), cut(1, { wrongMm2: 0, flat: false }), cut(2, { wrongMm2: 0 })]).kept).toMatchObject({ at: 2 });
});

it('coming off goes before every measure: a cut that catches gives way to one that comes off, however little that one gains', () => {
  const comes = (caught: Weight[]) => (one: Weight): boolean => !caught.includes(one);
  // The first catches, with its seams made even. A further way comes off and leaves a little less skin on the wrong side, less than the margin: taken.
  const first = cut(0, { wrongMm2: 12 }), other = cut(1, { wrongMm2: 11 });
  expect(choose([first, other], [], comes([first])).kept).toBe(other);
  // And one that leaves more, with a rougher seam: taken too. Both catch, or both come off: the measures decide as before, and the first stays.
  const worse = cut(1, { wrongMm2: 14, toothMm: 0.3, share: 1.2 });
  expect(choose([first, worse], [], comes([first])).kept).toBe(worse);
  expect(choose([first, worse], [], comes([first, worse])).kept).toBe(first);
  expect(choose([first, worse], [], comes([])).kept).toBe(first);
  // A peg built in that comes off before a flat face that catches.
  const pegged = cut(1, { wrongMm2: 14, flat: false });
  expect(choose([first, pegged], [], comes([first])).kept).toBe(pegged);
  // The cut made once more comes off where the first catches: kept, though no measure is better. And never the other way round.
  const little = cut(0, { wrongMm2: 4 }), same = cut(0, { wrongMm2: 4 });
  expect(choose([little], [same], comes([little])).kept).toBe(same);
  expect(choose([little], [cut(0, { wrongMm2: 4, toothMm: 0.3 })], comes([little])).kept).toMatchObject({ toothMm: 0.3 });
  const better = cut(0, { wrongMm2: 0, toothMm: 0 });
  expect(choose([little], [better], comes([better])).kept).toBe(little);
  // The one that is kept has been asked, also where it was weighed against nothing: the way it comes off in the end is told with it.
  const asked: Weight[] = [];
  choose([little], [null], (one) => { asked.push(one); return true; });
  expect(asked).toEqual([little]);
});

it('a way that the measures like and that catches is cut with the exact edge before it is given up: so cut, it may come off', () => {
  const much = others.wrongMm2 + 4, pegged = cut(0, { wrongMm2: much, flat: false }), flat = cut(1, { wrongMm2: much }), sharp = cut(1, { wrongMm2: much + 1 }), comes = (caught: Weight[]) => (one: Weight): boolean => !caught.includes(one);
  // The first has a peg built in and comes off. The next has a flat face and catches; cut with the exact edge it comes off, and is the one kept.
  const { kept, asks } = choose([pegged, flat], [null, sharp], comes([flat]));
  expect(kept).toBe(sharp);
  expect(asks).toContainEqual({ onlyWay: 1, jumpMm });
  // It is not cut a third time, and the peg's way is not cut once more for nothing.
  expect(asks.filter((a) => a.onlyWay !== undefined)).toEqual([{ onlyWay: 1, jumpMm }]);
  // The exact cut catches too, or cannot be made: the peg that comes off stays.
  expect(choose([pegged, flat], [null, sharp], comes([flat, sharp])).kept).toBe(pegged);
  expect(choose([pegged, flat], [null, null], comes([flat])).kept).toBe(pegged);
  // The same between two flat faces: clearly less skin on the wrong side, and it catches until it is cut exactly.
  const first = cut(0, { wrongMm2: much }), less = cut(1, { wrongMm2: 1 }), exact = cut(1, { wrongMm2: 1.5 });
  expect(choose([first, less], [null, exact], comes([less])).kept).toBe(exact);
  // Cut exactly it leaves no less than the first: the first stays.
  expect(choose([first, less], [null, cut(1, { wrongMm2: much })], comes([less])).kept).toBe(first);
});

it('where only a flat face is of use, a cut with a peg built in never takes the place of a flat one: what was kept before is kept still', () => {
  const much = others.wrongMm2 + 4, pegged = cut(0, { wrongMm2: much, flat: false }), flat = cut(1, { wrongMm2: much }), sharp = cut(1, { wrongMm2: much }), comes = (caught: Weight[]) => (one: Weight): boolean => !caught.includes(one);
  // No connector was chosen: a cut with a peg is thrown away by who asked. The flat face catches and is kept all the same, as it was before; its exact cut, which comes off, before it.
  expect(choose([pegged, flat], [null, null], comes([flat]), true).kept).toBe(flat);
  expect(choose([pegged, flat], [null, sharp], comes([flat]), true).kept).toBe(sharp);
  // A flat face that catches is not given up for a peg that comes off, on a further way or cut once more.
  const first = cut(0, { wrongMm2: much }), later = cut(1, { wrongMm2: 0, flat: false });
  expect(choose([first, later], [], comes([first]), true).kept).toBe(first);
  expect(choose([first], [cut(0, { wrongMm2: 0, flat: false })], comes([first]), true).kept).toBe(first);
  // With a connector allowed the peg that comes off is the better cut.
  expect(choose([first, later], [], comes([first])).kept).toBe(later);
  // A peg is not asked whether it comes off, where it is of no use.
  const asked: Weight[] = [];
  choose([pegged, flat], [null, null], (one) => { asked.push(one); return true; }, true);
  expect(asked).not.toContain(pegged);
});
