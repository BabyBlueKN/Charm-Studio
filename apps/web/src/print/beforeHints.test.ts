/** What is said of how the parts stand, by the button that saves: made-up parts only. */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import type { HeldPart } from './HoldCheck';

const kept = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } });
const { forget, setLearning } = await import('../state/learning');
const { answerPrint, askAbout, notePrintFacts } = await import('../state/learnedUse');
const { HoldSays, movedHint } = await import('./BeforeHints');

beforeEach(() => { setLearning(true); forget(); kept.clear(); });
const here = { printer: 'test-one', material: 'pla-one' };
const part = (name: string, lever: number, fine: boolean, brimMm = 0): HeldPart => ({ key: name, part: '0', name, feet: true, hold: { areaMm2: 9, heightMm: 70, places: 1, lever, need: 'foot', has: { brimMm, foot: false }, fine } });
const says = (parts: HeldPart[]): string => { const moved = movedHint(parts, here, () => 'studio'); return renderToStaticMarkup(createElement(HoldSays, { parts, moved, lower: [], here, stricter: null, disabled: false, onLower: vi.fn(), onHelp: vi.fn(), onFix: vi.fn(), onRemove: vi.fn() })); };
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
it('the hint about parts that came off before does not name it a second time', () => {
  told('one', 1, 'came-loose', 8);
  expect(says([part('Tall post', 8, true)])).toContain('data-testid="came-off-before"');
  told('two', 2, 'shifted', 8);
  const page = says([part('Tall post', 8, true)]);
  expect(page).toContain('data-testid="moved-before"');
  expect(page).not.toContain('data-testid="came-off-before"');
});
