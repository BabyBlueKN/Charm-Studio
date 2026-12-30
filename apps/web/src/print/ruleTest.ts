/** The test of the limits of "Check before saving" (brief 72): small numbered samples as a file for Bambu Studio, and how each came out, kept with what the app learned from prints. Nothing of it was printed yet. */
import { create } from 'zustand';
import { filamentById, slotFor, type BambuCatalog } from '@charm-studio/catalog';
import { safeDefaults } from '@charm-studio/defaults';
import { RULE_SAMPLES, type RuleSample, type RuleShape } from '@charm-studio/mesh';
import { careBetter, ruleAnswers, ruleEntry, tipLimit, type Came, type RuleAnswer } from '@charm-studio/learning';
import type { Risk } from '@charm-studio/bambu3mf';
import { figureInWorker } from '../export/client';
import { saveMade } from '../printing/madeFiles';
import { askModel } from '../split/model';
import { toast } from '../state/app';
import { decisionsInUse, keepDecisions } from '../state/learning';
import { letGoPlace, type LetGoOn } from './letGoTest';
import { ruleParts } from './ruleParts';

export const useRuleTest = create<{ open: boolean }>(() => ({ open: false }));
export const openRuleTest = (): void => useRuleTest.setState({ open: true });
export const closeRuleTest = (): void => useRuleTest.setState({ open: false });

const mm2 = (v: number): string => `${v} mm²`, mm = (v: number): string => `${v} mm`;
export const SAMPLE_NAMES: Record<RuleShape, (size: number) => string> = { tip: (v) => `Stands on ${mm2(v)}`, leg: (v) => `Leg in the air, ${mm(v)}`, neck: (v) => `Neck, ${mm(v)}`, post: (v) => `Post, ${mm(v)}` };
/** What is done for it, where anything is. */
export const SAMPLE_WAYS: Record<RuleSample['way'], string> = { plain: '', foot: 'with a joined foot', care: 'with care' };
/** What to say of a sample, the best first. */
export const SAMPLE_SAYS: Record<RuleShape, readonly (readonly [Came, string])[]> = {
  tip: [['good', 'Stood'], ['failed', 'Fell over']],
  leg: [['good', 'Clean'], ['rough', 'A little loose'], ['failed', 'Failed']],
  neck: [['good', 'Hard to break'], ['rough', 'Broke easily'], ['failed', 'Broke while printing']],
  post: [['good', 'Smooth to the top'], ['rough', 'Rough near the top'], ['failed', 'Fell over']],
};
export { RULE_SAMPLES };

export const sampleAnswers = (catalog: BambuCatalog | null, on: LetGoOn | null): RuleAnswer[] => { const p = on && letGoPlace(catalog, on); return p ? ruleAnswers(decisionsInUse(), p) : []; };
/** False when learning is off or this browser does not keep it. */
export function keepSample(catalog: BambuCatalog | null, on: LetGoOn, number: number, came: Came): boolean {
  const p = letGoPlace(catalog, on), s = RULE_SAMPLES[number - 1];
  return !!p && !!s && keepDecisions([ruleEntry({ sample: number, ...s, came }, p)]);
}
/** The strictest limit for a tip that the samples showed with any of these filaments. */
export const tipLimitFor = (catalog: BambuCatalog | null, printerId: string | null, products: readonly string[]): number => Math.max(safeDefaults.failedMm2, ...(printerId ? products.map((productId) => tipLimit(sampleAnswers(catalog, { printerId, productId }), safeDefaults.failedMm2)) : []));
/** Red also where a tip as small as this one fell in the test on this printer. */
export const riskHere = (risk: Risk, hold: { areaMm2: number; has: { foot: boolean } }, limitMm2: number): Risk => (risk.why === 'tip' && !risk.failed && !hold.has.foot && hold.areaMm2 < limitMm2 ? { ...risk, failed: true } : risk);
/** The same for each part on the printer of its file: a figure can be shared over two. */
export function risksOn(catalog: BambuCatalog | null, parts: readonly { risk: Risk | null; printer: string | null; hold: Parameters<typeof riskHere>[1] }[], products: readonly string[]): (Risk | null)[] {
  const limits = new Map([...new Set(parts.map((p) => p.printer))].map((id) => [id, tipLimitFor(catalog, id, products)]));
  return parts.map((p) => p.risk && riskHere(p.risk, p.hold, limits.get(p.printer)!));
}
export const careWasBetter = (catalog: BambuCatalog | null, printerId: string | null, products: readonly string[]): boolean | null => { const all = printerId ? products.map((productId) => careBetter(sampleAnswers(catalog, { printerId, productId }))) : []; return all.includes(false) ? false : all.includes(true) ? true : null; };
/** What the answers change, in a few words each. */
export function sampleFindings(answers: readonly RuleAnswer[]): string[] {
  const usual = safeDefaults.failedMm2, limit = tipLimit(answers, usual), tips = answers.filter((a) => a.shape === 'tip' && a.way === 'plain'), foot = answers.find((a) => a.way === 'foot'), bare = foot && tips.find((a) => a.size === foot.size), care = careBetter(answers);
  return [
    ...(limit > usual ? [`Parts that stand on less than ${mm2(Number(limit.toFixed(1)))} are red now, before it was ${mm2(usual)}.`] : tips.length === RULE_SAMPLES.filter((s) => s.shape === 'tip' && s.way === 'plain').length && tips.every((a) => a.came === 'good') ? [`All tips stood. The limit of ${mm2(usual)} stays, as a tall part falls sooner than a small sample.`] : []),
    ...(foot?.came === 'good' && bare?.came === 'failed' ? ['The joined foot held what fell without it.'] : []),
    ...(care === null ? [] : [care ? 'With care came out better. Print says so beside it.' : 'With care was no better here.']),
  ];
}

export async function saveRulePiece(catalog: BambuCatalog, { printerId, productId }: LetGoOn): Promise<void> {
  const product = filamentById(catalog, productId);
  if (!product) throw new Error('Choose a filament first.');
  const piece = await askModel((a) => a.rulePiece());
  const f = await figureInWorker({ title: 'Limits test', catalog, printerId, filaments: [slotFor(product, product.colours[0] ?? null)], ...ruleParts(piece) });
  if (!f.ok) throw new Error(f.issues.find((i) => i.severity === 'error')?.message ?? 'The test piece could not be made.');
  const file = 'Limits test.3mf';
  await saveMade({ files: [{ file, bytes: f.bytes, type: 'application/octet-stream' }], told: () => toast(`Saved ${file}. Open it in Bambu Studio and slice it there.`, 'success') });
}
