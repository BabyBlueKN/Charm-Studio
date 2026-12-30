import { describe, expect, it, vi } from 'vitest';
import type { RuleAnswer } from '@charm-studio/learning';
import { carePlaces, inAir, safetyOf, type Risk } from '@charm-studio/bambu3mf';
import { careDefaults, dangerDefaults, holdDefaults, safeDefaults } from '@charm-studio/defaults';
import { loadEngine, rulePiece } from '@charm-studio/mesh';

vi.mock('../export/client', () => ({}));
vi.mock('../split/model', () => ({}));
vi.mock('../state/app', () => ({ toast: () => {} }));
vi.mock('../printing/madeFiles', () => ({}));
vi.mock('../state/learning', () => ({}));
const { riskHere, RULE_SAMPLES, sampleFindings } = await import('./ruleTest');
const all = (came: Record<number, RuleAnswer['came']>): RuleAnswer[] => RULE_SAMPLES.flatMap((s, i) => (came[i + 1] ? [{ ...s, sample: i + 1, came: came[i + 1]! }] : []));

describe('what the test of the limits changes', () => {
  it('is said in a few words', () => {
    expect(sampleFindings([])).toEqual([]);
    expect(sampleFindings(all({ 1: 'good', 2: 'good', 3: 'good' }))).toEqual(['All tips stood. The limit of 1.6 mm² stays, as a tall part falls sooner than a small sample.']);
    // Not all tips are rated yet.
    expect(sampleFindings(all({ 1: 'good', 2: 'good' }))).toEqual([]);
    expect(sampleFindings(all({ 1: 'failed', 2: 'failed', 3: 'failed', 4: 'good' }))).toEqual(['Parts that stand on less than 3.2 mm² are red now, before it was 1.6 mm².', 'The joined foot held what fell without it.']);
    expect(sampleFindings(all({ 7: 'rough', 8: 'good' }))).toEqual(['With care came out better. Print says so beside it.']);
    expect(sampleFindings(all({ 7: 'good', 8: 'good', 9: 'good', 10: 'good' }))).toEqual(['With care was no better here.']);
  });
  it('makes a tip red that is as small as one that fell, and nothing else', () => {
    const tip: Risk = { why: 'tip', heightMm: 40, footMm2: 6 }, bare = { areaMm2: 2.5, has: { foot: false } };
    expect(riskHere(tip, bare, 1.6)).toBe(tip);
    expect(riskHere(tip, bare, 3.15).failed).toBe(true);
    expect(riskHere(tip, { ...bare, has: { foot: true } }, 3.15)).toBe(tip);
    expect(riskHere({ ...tip, why: 'top' }, bare, 3.15).failed).toBeUndefined();
  });
});

describe('what the check says of the samples themselves', () => {
  it('has the tips on both sides of the limit, names only the longer leg, and finds the neck and the post', async () => {
    const all = rulePiece(await loadEngine()), says = all.map((s) => safetyOf([s], { brimMm: 0, foot: s.way === 'foot' }, holdDefaults, safeDefaults));
    // With a joined foot so small a tip is still said, but not red.
    expect(says.slice(0, 4).map((r) => [r?.why ?? null, r?.failed ?? false])).toEqual([['tip', true], ['tip', true], ['tip', false], ['tip', false]]);
    expect(all.slice(4, 6).map((s) => inAir([s], dangerDefaults).leg !== null)).toEqual([false, true]);
    const care = all.map((s) => carePlaces(s, careDefaults));
    // More walls in the neck; the post is slim from a height on.
    expect(care[7]!.thin.length).toBeGreaterThan(0);
    expect(care[9]!.slimFrom).toBeGreaterThan(5);
  });
});
