/**
 * What the parts of the model in view are printed with: its few colours, the filament of each, and how the project is saved. One place for
 * "Colours and filaments" in the 3D Splitter and for the Print page (W-65), so that a choice made in one is seen in the other. It lasts until
 * another model is opened; the printer and the print order are choices of this browser (`plates.ts`).
 */
import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import { colourByCode, filamentById, slotFor, type BambuCatalog } from '@charm-studio/catalog';
import { splitterDefaults } from '@charm-studio/defaults';
import type { FilamentSlot, StrategyKind } from '@charm-studio/document';
import { isUnchanged, NO_CHANGES } from '@charm-studio/printopt';
import { usePrinting } from '../printing/printing';
import { useOwned } from '../printing/ownedFilaments';
import { planInks, spoolsToPrint, type Finish, type InkPlan, type OwnedSpool } from '../printing/spools';
import { saveMade, type Made } from '../printing/madeFiles';
import { ownOf, setOwn, useOwnPrint } from '../printing/ownPrint';
import type { TidyColours } from './colourAsk';
import { inksOfModel, makeProject, noSupportNow, supportNow, useModel, type PrintJob } from './model';
import { contactOf } from '../printing/contact';
import { piecesOf } from '../printing/purgePlaces';
import { splitWayFor, turnsOf, useOrder, usePieceShape, useSplitPrinter, useSplitWay, type Order } from './plates';
import type { PieceShape } from '@charm-studio/bambu3mf';
import type { Ink } from './worker';

interface InkChoice {
  /** The colours were asked for. */
  on: boolean;
  /** At most so many colours. */
  most: number;
  finish: Finish | null;
  /** Colours the user does not need, such as thin painted lines. */
  left: readonly string[];
  /** Another filament than the nearest, chosen for a colour. */
  chosen: Readonly<Record<string, OwnedSpool>>;
  /** Printed with the colours on the surface; null: not chosen. */
  painted: boolean | null;
  /** No support at all, also none from Bambu Studio. */
  noSupport: boolean;
  /** Support of our own only touches the parts, instead of small necks that are one with them. A try-out: no print has shown yet that it holds. */
  touch: boolean;
  /** Where it holds a face that shows it only touches, by itself: it leaves less there. */
  touchSeen: boolean;
  /** The roll at home for the layers of Bambu Studio's support that a part lies on. Null: the filament of the part. */
  contact: OwnedSpool | null;
  /** Parts whose support may be joined to them where it cannot only touch: for the parts as they are in `of`, and the very support that was asked about. Read with `joinOkNow`. */
  joinOk: { of: object; held: Readonly<Record<string, object | null>> } | null;
  /** Filaments that were put together at once, and what was chosen before, as long as nothing else is chosen since. */
  joined: { words: string; was: Pick<InkChoice, 'chosen' | 'left' | 'joined'>; chosen: InkChoice['chosen']; left: InkChoice['left'] } | null;
  /** `inks`: null for a file without colours. */
  found: { of: object; /** How the colours of the parts were cleaned then. */ tidy: TidyColours; most: number; inks: Ink[] | null; failed?: string } | null;
  /** What was said about the last file, as long as nothing changed. */
  said: { of: readonly unknown[]; text: string } | null;
}
const START: InkChoice = { on: false, most: splitterDefaults.filaments.most, finish: null, left: [], chosen: {}, painted: null, noSupport: false, touch: false, touchSeen: true, contact: null, joinOk: null, joined: null, found: null, said: null };
export const useInks = create<InkChoice>(() => START);
/** Another way to hold the parts is asked about anew. */
const HOLDS = ['touch', 'touchSeen', 'noSupport'] as const;
export const setInks = (change: Partial<InkChoice>): void => useInks.setState((was) => ({ ...(HOLDS.some((k) => change[k] !== undefined && change[k] !== was[k]) && { joinOk: null }), ...change }));
/** The support of these parts may be joined to them. */
export function joinSupport(keys: readonly string[]): void {
  const s = useModel.getState();
  setInks({ joinOk: { of: s.now, held: Object.fromEntries([...joinOkNow(useInks.getState(), s), ...keys].map((k) => [k, supportNow(s, k)])) } });
}
const NONE: readonly string[] = [];
/** The parts for which that was said, as they are held now. */
export const joinOkNow = ({ joinOk }: Pick<InkChoice, 'joinOk'>, s: Parameters<typeof supportNow>[0]): readonly string[] => (joinOk?.of === s.now ? Object.keys(joinOk.held).filter((k) => joinOk.held[k] === supportNow(s, k)) : NONE);
/** Prints these colours of the model with one filament. One step to undo. */
export function joinInks(hexes: readonly string[], spool: OwnedSpool, words: string): void {
  const { chosen: before, left: out, joined } = useInks.getState(), chosen = { ...before, ...Object.fromEntries(hexes.map((h) => [h, { productId: spool.productId, colour: spool.colour }])) }, left = out.filter((h) => !hexes.includes(h));
  setInks({ chosen, left, joined: { words, was: { chosen: before, left: out, joined }, chosen, left } });
}
/** What can be undone now. */
export const joinedNow = ({ joined, chosen, left }: InkChoice): InkChoice['joined'] => (joined && joined.chosen === chosen && joined.left === left ? joined : null);
export function undoJoin(): void {
  const j = joinedNow(useInks.getState());
  if (j) setInks(j.was);
}
// Another model has other colours. A model that is not kept yet has no name, so what was changed for it moves along when it gets one.
useModel.subscribe((s, was) => {
  const nameless = splitSubject(null);
  if (s.phase !== was.phase && s.phase !== 'open') {
    useInks.setState(START);
    setOwn(nameless, NO_CHANGES);
  } else if (!was.id && s.id && !isUnchanged(ownOf(nameless))) {
    setOwn(splitSubject(s.id), ownOf(nameless));
    setOwn(nameless, NO_CHANGES);
  } else if (was.id && s.id && was.id !== s.id && s.phase === 'open') {
    // It goes on as a copy, because another window changed the one it was (`keep`).
    setOwn(splitSubject(s.id), ownOf(splitSubject(was.id)));
  }
});

/** The colours of the parts as they are now, looked for as soon as they are asked for. */
export function useFoundInks(): InkChoice['found'] {
  const now = useModel((s) => s.now), tidy = useModel((s) => s.tidyColours), busy = useModel((s) => !!s.busy || s.phase !== 'open'), { on, most, found } = useInks();
  useEffect(() => {
    if (!on || busy || (found?.of === now && found.tidy === tidy && found.most === most)) return;
    let gone = false;
    inksOfModel(most).then((inks) => { if (!gone) setInks({ found: { of: now, tidy, most, inks } }); }, (e: unknown) => { if (!gone) setInks({ found: { of: now, tidy, most, inks: [], failed: e instanceof Error ? e.message : String(e) } }); });
    return () => { gone = true; };
  }, [on, busy, now, tidy, most, found]);
  return found;
}
/** The colours that were found, while they are those of the parts as they are cleaned now: with others a colour of a part would have no filament in the file. */
export const inksNow = (found: InkChoice['found'], tidy: TidyColours): Ink[] | null => (found?.tidy === tidy ? found.inks : null);
/** How many of these colours are printed: one that was left out before and is gone since does not count. */
export const usedInks = (plan: readonly InkPlan[], left: readonly string[]): number => plan.filter((p) => !left.includes(p.hex)).length;
/** The filament of every colour. Null until the colours and the list of filaments are there. */
export function useInkPlan(): InkPlan[] | null {
  const tidy = useModel((s) => s.tidyColours), inks = useInks((s) => inksNow(s.found, tidy)), finish = useInks((s) => s.finish), chosen = useInks((s) => s.chosen), owned = useOwned((o) => o.list), catalog = usePrinting((p) => p.catalog);
  return useMemo(() => (inks && catalog ? planInks(inks.map((i) => i.hex), owned, catalog, finish, chosen) : null), [inks, catalog, owned, finish, chosen]);
}

/** Painted, unless chosen otherwise, when the model is one part. */
export const paintedNow = (chosen: boolean | null, parts: number): boolean => chosen ?? parts === 1;

/** What was changed on the Print page is remembered for each model. */
export const splitSubject = (id: string | null): string => `model ${id}`;
/** All that the project is made from, except the parts: the same for looking at the plates and for saving. */
/** Another way to print the model than is chosen, to see what it would take. */
export interface OtherWay { order?: Order; shape?: PieceShape; painted?: boolean; strategy?: StrategyKind; /** On another printer than the chosen one, and only some of the parts. */ printerId?: string; only?: PrintJob['only'] }
export function splitJob(catalog: BambuCatalog, plan: readonly InkPlan[], other: OtherWay = {}): PrintJob | null {
  const { left, most, painted: chosen, noSupport, touch, touchSeen, contact } = useInks.getState(), joined = joinOkNow(useInks.getState(), useModel.getState()), id = other.printerId ?? useSplitPrinter.getState().id, order = other.order ?? useOrder.getState().order, many = useModel.getState().now.parts.length, subject = splitSubject(useModel.getState().id), own = ownOf(subject), pieceAt = piecesOf(subject);
  // Also when it was asked for with the colours of a moment ago.
  const { found } = useInks.getState();
  if (!id || !usedInks(plan, left) || (found && found.tidy !== useModel.getState().tidyColours)) return null;
  const { spools, to } = spoolsToPrint(plan, left), painted = other.painted ?? paintedNow(chosen, many), several = painted && many > 1, turns = several && order !== 'layers' && order !== 'plates' ? turnsOf(order, other.shape) : null;
  const filaments = spools.map((s): Omit<FilamentSlot, 'id'> => {
    const product = filamentById(catalog, s.productId)!;
    return slotFor(product, (s.code && colourByCode(product, s.code)) || product.colours.find((c) => c.name === s.colour) || null);
  });
  // Only where Bambu Studio makes support, layer by layer, and only one that comes off all these filaments again.
  const roll = !turns && !noSupportNow(noSupport, useModel.getState().lay) ? contactOf(contact, useOwned.getState().list, spools, catalog) : null;
  if (roll) { const product = filamentById(catalog, roll.productId)!; filaments.push(slotFor(product, product.colours.find((c) => c.name === roll.colour) ?? null)); }
  return { catalog, printerId: id, filaments, ...(roll && { contact: filaments.length }), most, to, colours: plan.map((p) => p.hex), painted, purgeMm3: turns?.purgeMm3, ...(turns?.shape && { shape: turns.shape }), ...(turns?.noPiece && { noPiece: true }), ...(turns && Object.keys(pieceAt).length > 0 && { pieceAt }), alone: several && order === 'plates', way: { ...splitWayFor(catalog, id, { ...useSplitWay.getState(), ...(other.strategy && { strategy: other.strategy }) }), own: own.all, parts: own.parts }, ...(noSupportNow(noSupport, useModel.getState().lay) && { noSupport: true }), ...(touch && { touch }), ...(touchSeen && { touchSeen }), ...(joined.length > 0 && { joinOk: joined }), ...(other.only && { only: other.only }) };
}

/** What the words about the last file are about. */
const saidOf = (plan: readonly InkPlan[] | null): unknown[] => {
  const { left, painted, noSupport, touch, touchSeen, contact } = useInks.getState(), { now, lay, id } = useModel.getState();
  return [now, useSplitPrinter.getState().id, paintedNow(painted, now.parts.length), plan, left, useOrder.getState().order, usePieceShape.getState().shape, noSupport, touch, touchSeen, contact, contact && useOwned.getState().list, lay, useSplitWay.getState(), ownOf(splitSubject(id)), piecesOf(splitSubject(id)), useModel.getState().tidyColours];
};
/** What was said about the last file, or null once something changed. */
export function useSaid(plan: readonly InkPlan[] | null): string | null {
  const said = useInks((s) => s.said);
  // Read again whenever one of them changes.
  useModel((s) => s.now); useModel((s) => s.lay); useModel((s) => s.tidyColours); useSplitPrinter(); useOrder(); usePieceShape(); useSplitWay(); useOwnPrint();
  useInks((s) => s.left); useInks((s) => s.painted); useInks((s) => s.noSupport); useInks((s) => s.touch); useInks((s) => s.touchSeen); useInks((s) => s.contact);
  useOwned((o) => o.list);
  const of = saidOf(plan);
  return said?.of.every((v, i) => v === of[i]) ? said.text : null;
}
/** Makes the project: the one way, from the Splitter and from the Print page, for saving it and for looking at its layers. */
export async function makeSplit(catalog: BambuCatalog, plan: readonly InkPlan[]): Promise<Made | null> {
  const of = saidOf(plan), job = splitJob(catalog, plan), made = job && (await makeProject(job));
  return made && { files: made.files, told: () => { made.told(); setInks({ said: { of, text: made.text } }); } };
}
/** The parts for one of two printers, as a project of their own. */
export async function saveShare(catalog: BambuCatalog, plan: readonly InkPlan[], other: OtherWay): Promise<boolean> { const job = splitJob(catalog, plan, other), made = job && (await makeProject(job)); if (made) await saveMade(made); return !!made; }
export const saveSplit = async (catalog: BambuCatalog, plan: readonly InkPlan[]): Promise<void> => void (await saveMade(await makeSplit(catalog, plan)));
