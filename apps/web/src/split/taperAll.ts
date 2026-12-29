/** One press for all joints (W-75): which cuts of a split can be made again with a joint that tapers in from its seam and then is flat, and as what. */
import type { Vec3 } from '@charm-studio/mesh';
import { splitterDefaults } from '@charm-studio/defaults';
import { otherPart } from './newSize';
import { CLEANUP, isMagnet, partedAt, taperShape, taperSizes, withSeams, type CutStep, type JointChoice, type PegChoice, type TaperStep } from './recipe';
import type { CutLine, CutLineFailed } from './toolDesk';

interface Was { key: string; flats?: readonly { cut: string }[]; clean?: { connectors: readonly { kind: string; placed?: unknown }[] } }
/**
 * What a cut is, seen from here. `line`: it goes along one line, and is made anew along that. `object`: the app chooses its joint again, as for a new
 * split. `flat`: its joint is one already. `own`: an eye or a claw that sits in a taper of its own. `no`: it goes through several places at once, or
 * is no cut that has a joint of this kind.
 */
export type TaperKind = 'line' | 'object' | 'flat' | 'own' | 'no';
export function taperKind(step: CutStep, parts: readonly Was[]): TaperKind {
  if (parts.some((p) => p.flats?.some((f) => f.cut === step.part))) return 'flat';
  if ('plane' in step) return step.at && step.at.length !== 1 ? 'no' : 'line';
  if ('outline' in step) return 'line';
  if ('loop' in step) return step.loop.rim || step.loop.foot ? 'no' : 'line';
  if ('object' in step) {
    if (typeof step.object !== 'string' || step.deeper || step.end) return 'no';
    return parts.some((p) => partedAt(p.key, `${step.part}.0`) === step.part && p.clean?.connectors.some((c) => c.kind === 'seat' || c.placed)) ? 'own' : 'object';
  }
  return 'no';
}
/** What is asked of the worker for the line of a cut, on the part as it is then. */
export interface LineAsk { planeLine(key: string, plane: { normal: Vec3; point: Vec3 }): Promise<Vec3[] | null>; cutLine(key: string, line: Vec3[], way: Vec3 | null): Promise<CutLine | CutLineFailed> }
/** The cut with the new joint, in the order to try: the raised side on the part that comes off, which then stands on its flat face, and else on the other. */
export async function taperSteps(step: CutStep, kind: TaperKind, api: LineAsk): Promise<CutStep[]> {
  const also = { ...(step.withLast && { withLast: true as const }), ...(step.looks && { looks: step.looks }) };
  if (kind === 'object' && 'object' in step) {
    const { plug: _, stand: _s, made: _m, ...rest } = step;
    return [withSeams({ ...rest, fill: step.fill ?? true, connector: { kind: 'auto', gapMm: step.connector?.gapMm ?? taperShape().gapMm }, cleanup: CLEANUP } as CutStep)];
  }
  if (kind !== 'line') return [];
  let line: Vec3[] | null = null, way: Vec3 | null = null;
  if ('plane' in step) {
    way = step.plane.normal;
    line = step.bend?.line ?? (await api.planeLine(step.part, step.at ? { normal: way, point: step.at[0]!.centre as Vec3 } : step.plane));
  } else if ('outline' in step) [line, way] = [step.outline.line, step.outline.way ?? null];
  else if ('loop' in step) [line, way] = [step.loop.points, step.loop.way];
  if (!line) return [];
  const cut = await api.cutLine(step.part, line, way);
  if (!cut.ok) return [];
  const taper: Omit<TaperStep['taper'], 'on'> = { line: cut.level ?? line, way: cut.flat ? cut.plane.normal : cut.way, shape: taperShape(), sizes: taperSizes() };
  return (['part', 'body'] as const).map((on) => withSeams({ part: step.part, taper: { ...taper, on }, ...also } as CutStep));
}
interface Made { key: string; min: Vec3; max: Vec3; volumeMm3: number }
/**
 * Whether the parts of a cut keep their names, which go by size: later steps ask for them by those, and a taper moves a little from one part to the
 * other. `was`: the parts as they were shown before, by name: each has to be where it was. Of one that is not known any more its volume tells
 * (`volumesMm3`), and two that are nearly the same size then cannot be told apart, which counts as no.
 */
export function sameNames(parts: readonly Made[], was: ReadonlyMap<string, Made>, volumesMm3: readonly number[] | undefined): boolean {
  if (parts.every((p) => was.has(p.key))) return otherPart(parts.map((p) => was.get(p.key)!), parts, 1, splitterDefaults.newSize.slackMm) === null;
  if (!volumesMm3) return true;
  if (volumesMm3.length !== parts.length) return false;
  const moved = volumesMm3.reduce((s, v, i) => s + Math.abs(v - parts[i]!.volumeMm3), 0);
  return volumesMm3.every((v, i) => volumesMm3.every((w, j) => i === j || Math.abs(v - w) > 2 * moved));
}
/**
 * The connectors after it. The new joints have none: no peg stands on a flat face, and loose ones can be added there. All others keep what they had,
 * also where that was chosen for all joints at once.
 */
export function pegsAfter(pegs: PegChoice, joints: readonly (readonly [string, string])[], done: ReadonlySet<string>, keyOf: (a: string, b: string) => string, as: (kind: NonNullable<PegChoice['all']>) => JointChoice): PegChoice {
  const { all, joints: had, ...rest } = pegs, next = { ...had };
  for (const [a, b] of joints) {
    const key = keyOf(a, b);
    if (isMagnet(next[key])) continue;
    if (done.has(partedAt(a, b))) delete next[key];
    else if (all && !next[key]) next[key] = as(all);
  }
  return { ...rest, ...(Object.keys(next).length > 0 && { joints: next }) };
}
/** What came of it, in a sentence or two. */
export function taperWords(done: number, had: number, kept: number): string {
  const n = (k: number, one: string, more: string): string => (k === 1 ? one : `${k} ${more}`);
  return `${done === 1 ? 'One joint tapers in from its seam and then is flat now' : `${done} joints taper in from their seam and then are flat now`}.${had ? ` ${n(had, 'One was so already.', 'were so already.')}` : ''}${kept ? ` ${n(kept, 'One kept what it had: there is no room for it there.', 'kept what they had: there is no room for it there.')}` : ''} Undo takes it back.`;
}
