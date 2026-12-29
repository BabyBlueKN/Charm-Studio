/** What is kept of a saved figure for the question after its print (W-72): a made-up figure of three parts, one name given twice. */
import { describe, expect, it, vi } from 'vitest';
import type { Hold } from '@charm-studio/bambu3mf/hold';
import { printEstimateDefaults } from '@charm-studio/defaults';
import type { ModelState } from './model';

vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', () => ({ toast: () => undefined }));
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { terminate(): void { /* never started */ } });
const { figureFacts, jointsByPart } = await import('./printFacts');

const parts = ['a', 'b', 'c', 'd'].map((key, i) => ({ key, number: i + 1 })), now = { parts, cuts: [] };
const joint = (between: [string, string], ask: object | null) => ({ between, loose: [], made: ask && { on: between[0], into: between[1], way: [0, 0, 1], apartMm: 0, ask } });
const s = { now, names: { a: 'Base', b: 'Top', c: 'Ear', d: 'Ear' }, lay: { on: true, stay: [], goal: 'looks', hand: { b: 'own' } }, plan: null, joinShown: null, joined: { now, joints: [
  joint(['a', 'b'], { kind: 'peg', widthMm: 5, lengthMm: 6, gapMm: 0.15, turnDeg: 0, at: [0, 0] }), joint(['b', 'c'], { kind: 'taper', shape: { gapMm: 0.1 }, at: [0, 0] }), joint(['b', 'd'], { kind: 'none', at: [0, 0] }), joint(['a', 'd'], null),
] } } as unknown as ModelState;
const hold = (lever: number, brimMm = 0): Hold => ({ areaMm2: 50, heightMm: 20, places: 1, lever, need: 'ok', has: { brimMm, foot: false }, fine: true });
const plate = (seconds: number, each: number[], support: boolean) => ({ seconds, grams: 10, binGrams: 0, changes: 0, swaps: 0, changeSeconds: 0, waste: { seconds: 0, grams: 0 }, causes: [], each, support });
const facts = (over: object = {}) => figureFacts(s, { printer: 'Test One', nozzle: 0.4, filaments: [{ name: 'PLA One' }, { name: 'PLA Two' }], holds: [hold(1), hold(2.4, 6), hold(0.5), hold(0.5)], ours: [false, true, false, false], noSupport: false, contact: null,
  parts: [{ name: 'Base', filament: 1 }, { name: 'Top', filament: 2 }, { name: 'Ear', filament: 1, support: false }, { name: 'Peg 1', filament: 1 }], result: { estimate: [plate(100, [5, 0], false), plate(200, [5, 5], true)], summary: { layerMm: 0.2 } }, ...over } as Parameters<typeof figureFacts>[1]);

describe('the facts of a saved figure', () => {
  it('each connector is under both its parts, with its own gap, and joints without one are not there', () => {
    expect([...jointsByPart(s)].map(([k, l]) => [k, l.map((j) => `${j.kind} ${j.gapMm} ${j.sizeMm ?? '-'}`)])).toEqual([['a', ['peg 0.15 5']], ['b', ['peg 0.15 5', 'taper 0.1 -']], ['c', ['taper 0.1 -']]]);
    // Those of another state of the figure say nothing about this one.
    expect(jointsByPart({ ...s, joined: { ...s.joined!, now: { parts: [], cuts: [] } } } as unknown as ModelState).size).toBe(0);
  });
  it('says of each part how it stood, its filament, its support and what it was laid for', () => {
    const f = facts();
    expect(f).toMatchObject({ printer: 'Test One', nozzle: 0.4, layerMm: 0.2, support: true, lever: 2.4, estimate: { estimate: printEstimateDefaults.version, seconds: 300, grams: 20, colours: 'two' } });
    expect(f.parts!.map((p) => [p.name, p.lever, p.brim, p.material, p.support, p.way, p.joints?.length ?? 0])).toEqual([['Base', 1, false, 'PLA One', 'studio', 'looks', 1], ['Top', 2.4, true, 'PLA Two', 'own', 'laid', 2], ['Ear', 0.5, false, 'PLA One', 'none', undefined, 0], ['Peg 1', 0.5, false, 'PLA One', 'studio', undefined, 0]]);
  });
  it('keeps what was measured of each part, and nothing where it was not', () => {
    const stand = { count: 3, mm2: 1.5, leg: { atMm: 1, aloneMm: 4, slim: 1.8 }, beside: 0.9, lever: 1, passes: 240 }, [one, two, three] = facts({ stands: [stand, { ...stand, leg: null }, null] }).parts!;
    expect(one).toMatchObject({ airPlaces: 3, airMm2: 1.5, legSlim: 1.8, legMm: 4, beside: 0.9, passes: 240 });
    expect(two).toMatchObject({ legSlim: 0, legMm: 0 });
    expect(three).not.toHaveProperty('airPlaces');
  });
  it('knows support that is switched off, and the filament of the contact layers', () => {
    expect(facts({ noSupport: true }).parts!.map((p) => p.support)).toEqual(['none', 'own', 'none', 'none']);
    expect(facts({ contact: 'PLA Two' })).toMatchObject({ contact: 'PLA Two', parts: [{ support: 'contact' }, { support: 'own' }, { support: 'none' }, { support: 'contact' }] });
  });
});
