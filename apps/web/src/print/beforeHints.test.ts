/** What is said of how the parts stand, by the button that saves: made-up parts only. */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { heldWords, HoldCheck, type HeldPart } from './HoldCheck';
import type { ShakyPart } from './standWords';

const kept = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } });
const { forget, setLearning } = await import('../state/learning');
const { answerPrint, askAbout, notePrintFacts } = await import('../state/learnedUse');
const { HoldSays, movedHint, saidBefore } = await import('./BeforeHints');

beforeEach(() => { setLearning(true); forget(); kept.clear(); });
const here = { printer: 'test-one', material: 'pla-one' };
const part = (name: string, lever: number, fine: boolean, brimMm = 0): HeldPart => ({ key: name, part: '0', name, feet: true, hold: { areaMm2: 9, heightMm: 70, places: 1, lever, need: 'foot', has: { brimMm, foot: false }, fine } });
const ways = { turn: vi.fn(), foot: null, ours: () => null, cut: null };
/** `tips`: the names of those that stand on a tip. */
const says = (parts: HeldPart[], tips: string[] = []): string => { const shaky = parts.filter((p) => tips.includes(p.name)).map((p): ShakyPart => ({ key: p.key, part: '0', name: p.name, risk: { why: 'tip', heightMm: 70, footMm2: 3 }, stand: { count: 0, mm2: 0, leg: null, beside: 1, lever: p.hold.lever, passes: 0 }, before: saidBefore(p, here, 'studio') })), moved = movedHint(parts.filter((p) => !tips.includes(p.name)), here, () => 'studio'); return renderToStaticMarkup(createElement(HoldSays, { parts, shaky, ways, moved, lower: [], here, stricter: null, disabled: false, onLower: vi.fn(), onHelp: vi.fn(), onFix: vi.fn(), onRemove: vi.fn() })); };
const told = (id: string, at: number, a: 'shifted' | 'came-loose', lever: number): void => {
  notePrintFacts(id, { printer: 'Test One', support: true, parts: [{ name: 'A', lever, heightMm: 70, brim: false, foot: false, material: 'PLA One', support: 'studio' }] });
  askAbout({ id, name: id, materials: ['PLA One'], at });
  answerPrint(a, [0]);
};

it('a part like one that moved higher up is still warned of when it may come off the plate, with its button', () => {
  told('one', 1, 'shifted', 2);
  const page = says([part('Tall post', 8, false)]);
  expect(page).toContain('data-testid="moved-before"');
  expect(page).toContain('Tall post may come off the plate while printing.');
  expect(page).toContain('Add a brim and a joined foot');
  // What it has by now can be taken away again too.
  expect(says([part('Tall post', 8, true, 4)])).toContain('data-testid="hold-fine"');
});
it('thin fins are offered only to those they would hold, and are called fins once they do', () => {
  const show = (...keys: string[]): string => renderToStaticMarkup(createElement(HoldCheck, { parts: [part('Column', 9, false), part('Block', 5, false)], disabled: false, onFix: vi.fn(), onRemove: vi.fn(), fins: { keys: new Set(keys), add: vi.fn() } }));
  expect(show()).not.toContain('hold-fins');
  expect(show('Column')).toContain('>Add fins to Column</button>');
  expect(show('Column', 'Block')).toContain('>Add fins</button>');
  const on = (name: string, has: Partial<HeldPart['hold']['has']>) => { const p = part(name, 9, true); return { ...p, hold: { ...p.hold, has: { ...p.hold.has, ...has } } }; }, fins = on('Column', { foot: true, fins: true });
  expect([heldWords([fins]), heldWords([on('Post', { foot: true })]), heldWords([on('Post', { brimMm: 5 })]), heldWords([fins, on('Post', { brimMm: 5 })])]).toEqual(['Column is held by thin fins.', 'Post is held by a joined foot.', 'Post is held by a brim.', 'Column and Post are held by thin fins or a brim.']);
});
it('the hint about parts that came off before does not name it a second time', () => {
  told('one', 1, 'came-loose', 8);
  expect(says([part('Tall post', 8, true)])).toContain('data-testid="came-off-before"');
  told('two', 2, 'shifted', 8);
  const page = says([part('Tall post', 8, true)]);
  expect(page).toContain('data-testid="moved-before"');
  expect(page).not.toContain('data-testid="came-off-before"');
});
it('names the worst two by name, the others are folded away, and the button is for all of them', () => {
  const page = says([part('Low', 4, false), part('Tallest', 9, false), part('Third', 5, false), { ...part('Thin leg', 3, false), stand: { count: 2, mm2: 1, leg: { atMm: 1, aloneMm: 6, slim: 2 }, beside: 0.9, lever: 3, passes: 0 } }]);
  expect(page).toContain('Tallest, Thin leg and 2 more may come off the plate while printing.');
  expect(page).toContain('Add a brim and a joined foot to each');
  const fold = page.slice(page.indexOf('data-testid="also-slim"'));
  expect(fold).toContain('Also slim: 2 more');
  expect(fold.indexOf('Third')).toBeLessThan(fold.indexOf('Low'));
  expect(says([part('One', 4, false), part('Two', 9, false)])).not.toContain('also-slim');
});
it('one like a part that moved comes before a taller one, and what cannot stand is named only once', () => {
  const low = { ...part('Like it', 4, false), said: true }, tall = part('Tallest', 9, false), third = part('Third', 8, false);
  expect(says([third, tall, low])).toContain('Like it, Tallest and 1 more may come off');
  const tip = part('On a tip', 70, false), page = says([tip, tall, third], ['On a tip']);
  expect(page).toContain('On a tip stands on a tip, 70 mm tall. It may fall over.');
  expect(page).toContain('Tallest and 1 more may come off the plate while printing.');
  expect(page).toContain('Also slim: 1 more');
});
it('a part on a tip is named once, with what became of one like it; the others keep their own lines', () => {
  told('one', 1, 'shifted', 8);
  const page = says([part('Long tail', 9, false), part('Tall post', 8, false)], ['Long tail']);
  expect(page.match(/Long tail/g)).toHaveLength(1);
  expect(page).toContain('Long tail stands on a tip, 70 mm tall. It may fall over. A part like it shifted near the top once before.');
  expect(page).toContain('Tall post: a part like this shifted near the top once before.');
  expect(page).toContain('Tall post may come off the plate while printing.');
  // One that came off the plate is said there too, and not a second time below.
  forget();
  told('two', 2, 'came-loose', 8);
  const off = says([part('Long tail', 9, true)], ['Long tail']);
  expect(off).toContain('It may fall over. A part like it came off the plate once before.');
  expect(off).not.toContain('came-off-before');
  forget();
  expect(says([part('Long tail', 9, true)], ['Long tail'])).toContain('It may fall over.</');
});
it('shared over two printers, a part is only like those that were printed on its own one', () => {
  told('one', 1, 'shifted', 8);
  const on = (key: string) => (key === 'There' ? { printer: 'test-two', material: 'pla-one' } : here);
  expect(movedHint([part('Here', 8, false), part('There', 8, false)], on, () => 'studio')?.keys).toEqual(['Here']);
});
