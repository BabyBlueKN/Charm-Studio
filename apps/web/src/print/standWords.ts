/** What cannot stand while it prints, in words (packages/bambu3mf/src/safe.ts). */
import { byDanger } from '@charm-studio/bambu3mf/danger';
import type { Hold, Risk, Stand } from '@charm-studio/bambu3mf';

/** `part`: its id on the plates that are drawn. */
export interface ShakyPart { key: string; part: string; name: string; risk: Risk; /** Measured for the order. */ stand?: Stand | null | undefined; /** Like one that moved or came loose in a print of this person. */ said?: boolean | undefined; /** What became of that one, in words. */ before?: string | null | undefined }
/** One that a brim and a joined foot would hold is named by "Will it hold on the plate?" (HoldCheck.tsx) already, where that has something against it. */
export const holdSaysIt = (risk: Risk, hold: Pick<Hold, 'fine'> | undefined): boolean => !!risk.footHelps && !!hold && !hold.fine;
/** Save asks first only where a print has shown that it fails: on a tip as small as those that fell. Too many questions are not read (lead, 2026-12-29). */
export const stopsSave = (p: Pick<ShakyPart, 'risk'>): boolean => !!p.risk.failed;
/** Only a mark at the part, with a joined foot to add: tall for its foot, and that would hold it. */
export const markOnly = (p: Pick<ShakyPart, 'risk'>): boolean => p.risk.why === 'top' && !!p.risk.footHelps;
type Placed = { hold?: Pick<Hold, 'lever'>; risk?: Risk; stand?: Stand | null | undefined; said?: boolean | undefined };
/** The worst first: see `byDanger`. Of what was not measured a tip, then a neck, then what is only too tall; of those the tallest. */
export const worstFirst = <P extends Placed>(list: readonly P[]): P[] => {
  const at = (p: P): number => (p.risk ? ['tip', 'neck', 'top'].indexOf(p.risk.why) : 3), judged = [...list].sort((a, b) => at(a) - at(b) || (b.risk?.heightMm ?? 0) - (a.risk?.heightMm ?? 0));
  return byDanger(judged, (p) => ({ said: !!p.said, lever: p.hold?.lever ?? p.stand?.lever ?? 0, slim: p.stand?.leg?.slim ?? 0 }));
};
/** 0: it stands. 1: a brim and a joined foot are enough. 2: neither. */
export const gradeOf = (r: Risk | null): 0 | 1 | 2 => (!r ? 0 : r.footHelps ? 1 : 2);
const mm = (v: number): string => (v < 1 ? 'less than 1 mm' : `${Math.round(v)} mm`);
export function shakyWords({ name, risk: { why, heightMm, neck } }: Pick<ShakyPart, 'name' | 'risk'>): string {
  const tall = `${Math.round(heightMm)} mm tall`;
  if (why === 'tip') return `${name} stands on a tip, ${tall}. It may fall over.`;
  if (why === 'neck') return `${name} has a thin neck under a heavy top. It may break off or fall over at about ${mm(neck!.atMm)} up.`;
  return `${name} is top-heavy, ${tall}. It may fall over.`;
}
