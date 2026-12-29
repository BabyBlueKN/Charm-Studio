/** What a print needs of a filament against what is left (W-71): one line beside the filament, and what is missing once above the save button. It never stops saving. */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { filamentById, findSpool, nearestSpools } from '@charm-studio/catalog';
import type { PrintCost } from '../export/shownPart';
import { aboutGrams } from '../print/costs';
import { gramWords } from '../print/layers';
import { shortSpool } from '../print/words';
import { useOwned } from '../printing/ownedFilaments';
import { usePrinting } from '../printing/printing';
import { nearness } from '../printing/spools';
import { Problem } from '../ui/Problem';
import './inventory.css';
import { spoolOfSlot, type Known } from './known';
import type { Level, Use } from './needs';
import { useStock } from './stock';
import { keyOfSpool, levelFor, plannedOf, useWaiting } from './waiting';

/** What the print in view takes. `subject`: its design or model, whose own saved files do not count twice. */
export interface Needs { uses: readonly Use[]; about: boolean; subject: string; /** Of a figure: those it would be saved for. */ printers?: readonly string[] | undefined }
export function useNeeds(cost: PrintCost | undefined, subject: string, printers?: readonly string[]): Needs | null {
  const at = printers?.join(' ');
  return useMemo(() => (cost && !('problem' in cost) ? { uses: cost.uses, about: cost.about, subject, printers: at?.split(' ').filter(Boolean) } : null), [cost, subject, at]);
}
const InView = createContext<Needs | null>(null);
const SubjectInView = createContext('');
/** `subject`: the design or model in view, known also while what it takes is not. */
export const NeedsOf = ({ of, subject = '', children }: { of: Needs | null; subject?: string; children: ReactNode }) => <InView value={of}><SubjectInView value={subject}>{children}</SubjectInView></InView>;
export const useSubjectHere = (): string => useContext(SubjectInView);

/** For the list of what to load (printers/LoadThese.tsx). */
export const useNeedsHere = (): Needs | null => useContext(InView);

interface Need { known: Known; name: string; hex: string; grams: number; most: number; level: Level | null }
/** Each filament once, with what is left of it. */
function useLevels(needs: Needs | null): Need[] {
  const cat = usePrinting((s) => s.catalog), jobs = useWaiting((s) => s.jobs), rows = useStock((s) => s.rows), refs = useStock((s) => s.refs);
  return useMemo(() => {
    const all = new Map<string, Need & { of: Use['of'] }>(), planned = plannedOf(jobs, cat, needs);
    for (const u of needs?.uses ?? []) {
      const known = spoolOfSlot(cat, u.of);
      if (!known) continue;
      const k = keyOfSpool(known), had = all.get(k);
      all.set(k, { known, of: u.of, name: shortSpool(u.of.name, u.of.colourName), hex: u.of.hex, grams: (had?.grams ?? 0) + u.grams, most: (had?.most ?? 0) + ((needs!.about && u.most) || u.grams), level: null });
    }
    return [...all.values()].map((n) => ({ ...n, level: levelFor(n.of, n.grams, n.most, cat, planned) }));
  }, [needs, cat, jobs, rows, refs]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** As in the list, which counts whole grams. */
const onList = (g: number): string => `${Math.round(g)} g`;
const says = (g: number, about: boolean): string => (about ? aboutGrams(g) : gramWords(g));
const RollWords = ({ l }: { l: Level }) => <><strong>{l.full ? 'Take a full roll.' : 'Needs a second roll.'}</strong> {l.open >= 0.5 ? `${onList(l.open)} on the open one.` : ''}</>;

const planned = (l: Level): string => (l.planned >= 0.5 ? ` (${onList(l.planned)} planned)` : '');
const tight = (n: Need, l: Level, about: boolean): string => `Tight: ${says(n.grams, about)} of ${onList(l.left)} left${planned(l)}, check it in Bambu Studio.`;

/** Under one filament. Nothing while it is not known, or when the filament is not on the list. */
export function NeedLine({ now, disabled, onPick }: { now: { productId: string | null; colour: string; hex: string } | null; disabled?: boolean | undefined; onPick: (s: Known) => void }) {
  const needs = useContext(InView), all = useLevels(needs), cat = usePrinting((s) => s.catalog), owned = useOwned((s) => s.list), jobs = useWaiting((s) => s.jobs);
  const need = now?.productId ? all.find((n) => n.known.productId === now.productId && n.known.colour === now.colour) : undefined, l = need?.level;
  const other = useMemo(() => {
    if (!cat || !need || l?.lasts !== 'short') return null;
    const type = filamentById(cat, need.known.productId)?.type, planned = plannedOf(jobs, cat, needs);
    const enough = owned.filter((o) => keyOfSpool(o) !== keyOfSpool(need.known)).flatMap((o) => {
      const s = findSpool(cat.filaments, o.productId, o.colour), also = all.find((n) => keyOfSpool(n.known) === keyOfSpool(o)), l = s && levelFor({ productId: o.productId, vendor: '', name: s.product, colourName: o.colour, hex: s.hex }, need.grams + (also?.grams ?? 0), need.most + (also?.most ?? 0), cat, planned);
      // Another material needs other settings, so only the same one is offered.
      return s?.type === type && l && l.lasts !== 'short' && !l.hair ? [s] : [];
    });
    return nearestSpools(need.hex, enough, 1)[0] ?? null;
  }, [cat, need, l, owned, jobs, all, needs]);
  if (!need || !l || !needs) return null;
  return (
    <p className={`need-line ${l.lasts}`} data-testid="need-line" data-lasts={l.lasts}>
      {l.lasts === 'tight' && l.hair ? <strong>{tight(need, l, needs.about)}</strong> : <span>Needs {says(need.grams, needs.about)}, {onList(l.left)} left{planned(l)}.</span>}{' '}
      {l.lasts === 'tight' && !l.hair && <><strong>{l.full ? 'Take a full roll to be sure.' : 'Have another roll ready.'}</strong> {onList(l.open)} on the open one.</>}
      {l.lasts === 'second' && <><RollWords l={l} />{l.hair && <strong> Tight, check it in Bambu Studio.</strong>}</>}
      {l.lasts === 'short' && <strong>Not enough: {says(l.short, needs.about)} short.</strong>}
      {other && <> Nearest with enough: {shortSpool(other.spool.product, other.spool.colour)}, {nearness(other.distance)}. <button type="button" className="link-btn" disabled={disabled} data-testid="need-use" onClick={() => onPick({ productId: other.spool.productId, colour: other.spool.colour })}>Use it</button></>}
    </p>
  );
}

/** Once above the save button: the filaments that are short, then those that need another roll. */
export function NeedWarning({ needs }: { needs: Needs | null }) {
  const all = useLevels(needs), short = all.filter((n) => n.level?.lasts === 'short'), second = all.filter((n) => n.level?.lasts === 'second'), hair = all.filter((n) => n.level?.lasts === 'tight' && n.level.hair);
  if (!needs || (!short.length && !second.length && !hair.length)) return null;
  const list = [...short.map((n) => `Not enough ${n.name}: ${says(n.level!.short, needs.about)} short.`), ...second.map((n) => (n.level!.full ? `${n.name}: take a full roll.` : `${n.name} needs a second roll.`)), ...hair.map((n) => `${n.name}. ${tight(n, n.level!, needs.about)}`)], more = list.length - 2;
  return <Problem severity="warning" testId="need-warning" message={[...list.slice(0, 2), more > 0 && `And ${more} more, see Colours.`].filter(Boolean).join('\n')} />;
}

/** All filaments of the print, for a page without rows of its own for them. Only those on the list. */
export function NeedList({ needs }: { needs: Needs | null }) {
  const all = useLevels(needs).filter((n) => n.level);
  if (!needs || !all.length) return null;
  return (
    <ul className="need-list" aria-label="Filament for this print" data-testid="need-list">
      {all.map((n) => <li key={keyOfSpool(n.known)}><i style={{ background: n.hex }} aria-hidden /><span><b>{n.name}</b><NeedsOf of={needs}><NeedLine now={{ ...n.known, hex: n.hex }} onPick={() => undefined} /></NeedsOf></span></li>)}
    </ul>
  );
}
