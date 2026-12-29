import { describe, expect, it, vi } from 'vitest';
import { outOfTheWay, type AtWork } from './onlyPart';

const at = (tool: Partial<AtWork['tool']>, more: Partial<AtWork> = {}): AtWork => ({ tool: { kind: null, step: 'choose', part: null, made: null, ...tool }, part: null, others: false, ...more });
const PARTS = ['body', 'arm', 'head'];

describe('what is out of the way while a part is cut', () => {
  it('hides all but the part the tool is on, while it is chosen and while the cut is checked', () => {
    expect(outOfTheWay(PARTS, at({ kind: 'click', part: 'body' }))).toEqual(['arm', 'head']);
    expect(outOfTheWay(PARTS, at({ kind: 'draw', step: 'check', part: 'head' }))).toEqual(['body', 'arm']);
  });
  it('shows both pieces once it is cut', () => expect(outOfTheWay(['body.0', 'body.1', 'arm', 'head'], at({ kind: 'click', step: 'done', part: 'body', made: { piece: 'body.1', body: 'body.0' } }))).toEqual(['arm', 'head']));
  it('hides nothing without a tool, with the switch on, with one part, or when the part is not there', () => {
    expect(outOfTheWay(PARTS, at({}))).toEqual([]);
    expect(outOfTheWay(PARTS, at({ kind: 'click', part: 'body' }, { others: true }))).toEqual([]);
    expect(outOfTheWay(['body'], at({ kind: 'click', part: 'body' }))).toEqual([]);
    expect(outOfTheWay(PARTS, at({ kind: 'click', part: 'gone' }))).toEqual([]);
  });
  it('goes by the part the dots are on in the first step, and by the tool\'s own after that', () => {
    expect(outOfTheWay(PARTS, at({ kind: 'draw', part: 'body' }, { part: 'arm' }))).toEqual(['body', 'head']);
    expect(outOfTheWay(PARTS, at({ kind: 'draw', step: 'check', part: 'arm' }, { part: 'body' }))).toEqual(['body', 'head']);
  });
  it('does the same for a plan or a line on one part', () => expect(outOfTheWay(PARTS, at({}, { part: 'body' }))).toEqual(['arm', 'head']));
});

it('hides the others until somebody says otherwise, and remembers that', async () => {
  const store: Record<string, string> = {};
  vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } });
  const opened = async (): Promise<typeof import('./onlyPart')> => { vi.resetModules(); return import('./onlyPart'); };
  const first = await opened();
  expect(first.useOnlyPart.getState().others).toBe(false);
  first.showOthers(true);
  expect((await opened()).useOnlyPart.getState().others).toBe(true);
  (await opened()).showOthers(false);
  expect((await opened()).useOnlyPart.getState().others).toBe(false);
  vi.unstubAllGlobals();
});
