/** What cannot stand while it prints, in words (packages/bambu3mf/src/safe.ts). */
import type { Hold, Risk } from '@charm-studio/bambu3mf';

/** `part`: its id on the plates that are drawn. */
export interface ShakyPart { key: string; part: string; name: string; risk: Risk; /** What became of a part like it in a print of this person, in words. */ before?: string | null | undefined }
/** One that a brim and a joined foot would hold is named by "Will it hold on the plate?" (HoldCheck.tsx) already, where that has something against it. */
export const holdSaysIt = (risk: Risk, hold: Pick<Hold, 'fine'> | undefined): boolean => !!risk.footHelps && !!hold && !hold.fine;
/** Save asks first only where parts like it have failed in print: on a tip, or with a thin neck. Too many questions are not read (lead, 2026-12-29). */
export const stopsSave = (p: Pick<ShakyPart, 'risk'>): boolean => p.risk.why !== 'top';
/** Only a mark at the part, with a joined foot to add: tall for its foot, and that would hold it. */
export const markOnly = (p: Pick<ShakyPart, 'risk'>): boolean => !stopsSave(p) && !!p.risk.footHelps;
/** The worst first: a tip, then a neck, then what is only too tall; of those the tallest. */
export const worstFirst = <P extends Pick<ShakyPart, 'risk'>>(list: readonly P[]): P[] => { const at = (p: P): number => ['tip', 'neck', 'top'].indexOf(p.risk.why); return [...list].sort((a, b) => at(a) - at(b) || b.risk.heightMm - a.risk.heightMm); };
/** 0: it stands. 1: a brim and a joined foot are enough. 2: neither. */
export const gradeOf = (r: Risk | null): 0 | 1 | 2 => (!r ? 0 : r.footHelps ? 1 : 2);
const mm = (v: number): string => (v < 1 ? 'less than 1 mm' : `${Math.round(v)} mm`);
export function shakyWords({ name, risk: { why, heightMm, neck } }: Pick<ShakyPart, 'name' | 'risk'>): string {
  const tall = `${Math.round(heightMm)} mm tall`;
  if (why === 'tip') return `${name} stands on a tip, ${tall}. It may fall over.`;
  if (why === 'neck') return `${name} has a thin neck under a heavy top. It may break off or fall over at about ${mm(neck!.atMm)} up.`;
  return `${name} is top-heavy, ${tall}. It may fall over.`;
}
