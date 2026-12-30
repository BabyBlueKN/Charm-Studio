import { describe, expect, it, vi } from 'vitest';
import { ruleEntry, type RuleAnswer } from '@charm-studio/learning';
import { carePlaces, inAir, safetyOf, type Risk } from '@charm-studio/bambu3mf';
import { careDefaults, dangerDefaults, holdDefaults, safeDefaults } from '@charm-studio/defaults';
import { loadEngine, rulePiece } from '@charm-studio/mesh';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject } from '@charm-studio/bambu3mf';
import { strFromU8, unzipSync } from 'fflate';
import { ruleParts } from './ruleParts';
import { letGoPlace } from './letGoTest';

vi.mock('../export/client', () => ({}));
vi.mock('../split/model', () => ({}));
vi.mock('../state/app', () => ({ toast: () => {} }));
vi.mock('../printing/madeFiles', () => ({}));
const kept = vi.hoisted(() => ({ all: [] as unknown[] }));
vi.mock('../state/learning', () => ({ decisionsInUse: () => kept.all }));
const { riskHere, risksOn, RULE_SAMPLES, sampleFindings } = await import('./ruleTest');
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
  it('counts for the printer it fell on: of a figure shared over two, only the part on that one is red', () => {
    const pla = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!.id, risk: Risk = { why: 'tip', heightMm: 40, footMm2: 6 }, hold = { areaMm2: 2.5, has: { foot: false } }, on = (printer: string | null) => ({ risk, hold, printer });
    const fell = (printerId: string): void => { kept.all = [{ ...ruleEntry({ sample: 3, shape: 'tip', size: 3, way: 'plain', came: 'failed' }, letGoPlace(catalog, { printerId, productId: pla })!), when: 1, app: 'x' }]; }, red = () => risksOn(catalog, [on('N2S'), on('N6'), on('N2S'), on(null)], [pla]).map((r) => !!r?.failed);
    fell('N6');
    expect(red()).toEqual([false, true, false, false]);
    fell('N2S');
    expect(red()).toEqual([true, false, true, false]);
    expect(risksOn(catalog, [{ ...on('N2S'), risk: null }], [pla])).toEqual([null]);
    kept.all = [];
    expect(red()).toEqual([false, false, false, false]);
  });
});

describe('what the check says of the samples themselves', () => {
  it('has the tips on both sides of the limit, names only the longer leg, and finds the neck and the post', async () => {
    const all = rulePiece(await loadEngine()).samples, says = all.map((s) => safetyOf([s], { brimMm: 0, foot: s.way === 'foot' }, holdDefaults, safeDefaults));
    // With a joined foot so small a tip is still said, but not red.
    expect(says.slice(0, 4).map((r) => [r?.why ?? null, r?.failed ?? false])).toEqual([['tip', true], ['tip', true], ['tip', false], ['tip', false]]);
    expect(all.slice(4, 6).map((s) => inAir([s], dangerDefaults).leg !== null)).toEqual([false, true]);
    const care = all.map((s) => carePlaces(s, careDefaults));
    // More walls in the neck; the post is slim from a height on.
    expect(care[7]!.thin.length).toBeGreaterThan(0);
    expect(care[9]!.slimFrom).toBeGreaterThan(5);
  });
});

describe('the file with the samples', () => {
  it('prints the tips after all others, in an object of their own, with a foot at number 4 and no brim', async () => {
    const basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, piece = rulePiece(await loadEngine());
    for (const printerId of ['N2S', 'N6']) {
      const r = buildFigureProject({ title: 'Limits test', catalog, presets, printerId, filaments: [slotFor(basic, basic.colours[0]!)], ...ruleParts(piece) });
      if (!r.ok) throw new Error(r.issues.map((i) => i.message).join(' '));
      expect([r.plates.length, r.clashes, r.usualOrder]).toEqual([1, undefined, undefined]);
      const config = strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!), objects = config.split('<object ').slice(1), names = objects.map((o) => [...o.matchAll(/<part [^>]*>\s*<metadata key="name" value="([^"]+)"/g)].map((m) => m[1]!));
      expect(config).toContain('key="print_sequence" value="by object"');
      expect(names[0]!.filter((n) => /^Sample \d+$/.test(n))).toEqual(['5', '6', '7', '8', '9', '10'].map((n) => `Sample ${n}`));
      expect(names[1]).toEqual(['Rack', 'Sample 1', 'Sample 2', 'Sample 3', 'Sample 4', 'Sample 4, foot']);
      expect(objects.every((o) => o.includes('key="brim_type" value="no_brim"'))).toBe(true);
    }
  });
});
