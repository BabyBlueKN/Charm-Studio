/**
 * What the parts of the model in view are printed with: its few colours, the filament of each, and how the project is saved. One place for
 * "Colours and filaments" in the 3D Splitter and for the Print page (W-65), so that a choice made in one is seen in the other. It lasts until
 * another model is opened; the printer and the print order are choices of this browser (`plates.ts`).
 */
import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import { colourByCode, filamentById, findSpool, printerById, slotFor, type BambuCatalog, type Spool } from '@charm-studio/catalog';
import { splitterDefaults } from '@charm-studio/defaults';
import type { FilamentSlot, StrategyKind } from '@charm-studio/document';
import { isUnchanged, NO_CHANGES } from '@charm-studio/printopt';
import { loadCatalog, loadVendorCatalog, usePrinting } from '../printing/printing';
import { useOwned } from '../printing/ownedFilaments';
import { planInks, spoolsToPrint, unchosen, type Finish, type InkPlan, type OwnedSpool, type PaintWay } from '../printing/spools';
import { saveMade, type Made } from '../printing/madeFiles';
import { ownOf, setOwn, splitSubject, useOwnPrint } from '../printing/ownPrint';
import type { TidyColours } from './colourAsk';
import { heirsOf } from './partHeirs';
import { chosenWith, MOST_COATS, handInks, handNow, namesBrands, type HandInk, type Paint } from './handPaint';
import { askModel, asOnPlates, changePaint, chooseHold, domesOfOurs, setPaint, handOf, inksFrom, inksOfModel, makeProject, meetingOfModel, noSlicerNow, setNecks, supportNow, useModel, type PrintJob } from './model';
import { contactOf } from '../printing/contact';
import { platesOfHand, putPlates, staysIn } from '../printing/handPlaces';
import { piecesOf, putPiece } from '../printing/purgePlaces';
import { carryMarks, dropMarks, marksOf } from '../printing/splitMarks';
import { awayNumber, awayOf } from '../printing/colorAway';
import { leftOutOf } from '../printing/printedAlready';
import { askSet, othersOf, useFigureSet } from '../print/figureSet';
import type { SetAsk } from '../export/figureSet';
import { splitWayFor, turnsOf, useOrder, usePieceShape, useSecondNozzle, useSplitPrinter, useSplitWay, useTowerUse, type Order } from './plates';
import { isUseful, type PieceShape, type UsefulShape } from '@charm-studio/bambu3mf';
import type { InFilaments, Ink } from './worker';

export interface Alike { hexes: readonly string[]; was: readonly (OwnedSpool | null)[]; into: OwnedSpool; /** The names of both filaments. */ from: string; to: string }
interface InkChoice {
  /** The colours were asked for. */
  on: boolean;
  /** "Paint with filaments" is open (`byHand.ts`). */
  panel: boolean;
  /** At most so many colours. */
  most: number;
  finish: Finish | null;
  /** Colours the user does not need, such as thin painted lines. */
  left: readonly string[];
  /** Another filament than the nearest, chosen for a colour. */
  chosen: Readonly<Record<string, OwnedSpool>>;
  /** Printed with the colours on the surface; null: not chosen. */
  painted: boolean | null;
  /** No support from Bambu Studio. It is never the app that asks for it (owner, 2026-12-29: two parts failed on it), only a person. */
  noSupport: boolean;
  /** Support of our own only touches the parts, by itself (owner, 2026-12-28: joined necks leave marks), instead of small necks that are one with them. Not proven: no print has shown yet that it holds. Kept with the model (`LayChoice.necks`); here it is as it is now. */
  touch: boolean;
  /** Where it holds a face that shows it only touches, by itself: it leaves less there. */
  touchSeen: boolean;
  /** The roll at home for the layers of Bambu Studio's support that a part lies on. Null: the filament of the part. */
  contact: OwnedSpool | null;
  /** Parts whose support may be joined to them where it cannot only touch: for the parts as they are in `of`, and the very support that was asked about. Read with `joinOkNow`. */
  joinOk: { of: object; held: Readonly<Record<string, object | null>> } | null;
  /** Filaments that were put together at once, and what was chosen before, as long as nothing else is chosen since. */
  joined: { words: string; was: Pick<InkChoice, 'chosen' | 'left' | 'joined'>; chosen: InkChoice['chosen']; left: InkChoice['left'] } | null;
  /** Shades that were offered as one filament, each to be undone by itself: the colours of the model, what was chosen for them before, and the filament they got. */
  alike: readonly Alike[];
  /** `inks`: null for a file without colours. */
  found: { of: object; /** How the colours of the parts were cleaned then. */ tidy: TidyColours; most: number; hand: Paint['hand']; inks: Ink[] | null; failed?: string } | null;
  /** What was said about the last file, as long as nothing changed. */
  said: { of: readonly unknown[]; text: string } | null;
}
const START: InkChoice = { on: false, panel: false, most: splitterDefaults.filaments.most, finish: null, left: [], chosen: {}, painted: null, noSupport: true, touch: true, touchSeen: true, contact: null, joinOk: null, joined: null, alike: [], found: null, said: null };
export const useInks = create<InkChoice>(() => START);
/** Another way to hold the parts is asked about anew. */
const HOLDS = ['touch', 'touchSeen', 'noSupport'] as const;
/** What is chosen about filaments is kept with the model, each change a step that Undo takes back; here it is as it is now. */
export function setInks(change: Partial<InkChoice>): void {
  useInks.setState((was) => ({ ...(HOLDS.some((k) => change[k] !== undefined && change[k] !== was[k]) && { joinOk: null }), ...change }));
  const { chosen, left, most, finish, painted } = change, kept: Partial<Paint> = { ...(chosen && { chosen }), ...(left && { left }), ...(most !== undefined && { most }), ...(finish !== undefined && { finish: finish ?? undefined }), ...(painted !== undefined && { painted: painted ?? undefined }) } as Partial<Paint>;
  if (Object.keys(kept).length) changePaint(kept);
  if (change.touch !== undefined) setNecks(!change.touch);
  if (change.noSupport !== undefined) chooseHold({ slicer: !change.noSupport });
}
/** The support of these parts may be joined to them. */
export function joinSupport(keys: readonly string[]): void {
  const s = useModel.getState();
  setInks({ joinOk: { of: s.now, held: Object.fromEntries([...joinOkNow(useInks.getState(), s), ...keys].map((k) => [k, supportNow(s, k)])) } });
}
/** Bambu Studio holds the parts, or nothing does: ours goes. A brim, or another side to stand on, is no support and stays. */
export function withoutOurs(noSupport: boolean): void {
  const s = useModel.getState(), { lay } = s, tilts = domesOfOurs(s);
  chooseHold({ ...(lay.props && { props: 'steady' as const }), tilt: Object.fromEntries(tilts.map((k) => [k, false])), slicer: !noSupport });
  setInks({ noSupport });
}
/** Whether the question how a part is held stands beside the button that saves: then it is not said a second time elsewhere. */
export const useHoldAsk = create<{ beside: boolean }>(() => ({ beside: false }));
const NONE: readonly string[] = [];
/** The parts for which that was said, as they are held now. */
export const joinOkNow = ({ joinOk }: Pick<InkChoice, 'joinOk'>, s: Parameters<typeof supportNow>[0]): readonly string[] => (joinOk?.of === s.now ? Object.keys(joinOk.held).filter((k) => joinOk.held[k] === supportNow(s, k)) : NONE);
/** Prints these colours of the model with one filament. One step to undo. */
export function joinInks(hexes: readonly string[], spool: OwnedSpool, words: string): void {
  const { chosen: before, left: out, joined } = useInks.getState(), chosen = { ...before, ...Object.fromEntries(hexes.map((h) => [h, { productId: spool.productId, colour: spool.colour }])) }, left = out.filter((h) => !hexes.includes(h));
  setInks({ chosen, left, joined: { words, was: { chosen: before, left: out, joined }, chosen, left } });
}
const sameSpool = (a: OwnedSpool | undefined, b: OwnedSpool): boolean => a?.productId === b.productId && a.colour === b.colour;
/** Prints a shade in the filament of an alike one. Everything else stays as it is chosen. */
export function printAlike({ hexes, into, from, to }: Omit<Alike, 'was'>): void {
  const { chosen } = useInks.getState(), was = hexes.map((h) => chosen[h] ?? null), spool = { productId: into.productId, colour: into.colour };
  setInks({ chosen: { ...chosen, ...Object.fromEntries(hexes.map((h) => [h, spool])) }, alike: [...alikeNow(useInks.getState()), { hexes, was, into: spool, from, to }] });
}
/** Those that can be undone: whose colours still have the filament they got. */
export const alikeNow = ({ alike, chosen }: Pick<InkChoice, 'alike' | 'chosen'>): readonly Alike[] => alike.filter((a) => a.hexes.every((h) => sameSpool(chosen[h], a.into)));
/** Gives this shade its own filament back, whatever was chosen for other colours since. */
export function undoAlike(one: Alike): void {
  const { chosen, alike } = useInks.getState(), next = { ...chosen };
  one.hexes.forEach((h, i) => { const w = one.was[i]; if (w) next[h] = w; else delete next[h]; });
  setInks({ chosen: next, alike: alike.filter((a) => a !== one) });
}
/** What can be undone now. */
export const joinedNow = ({ joined, chosen, left }: InkChoice): InkChoice['joined'] => (joined && joined.chosen === chosen && joined.left === left ? joined : null);
export function undoJoin(): void {
  const j = joinedNow(useInks.getState());
  if (j) setInks(j.was);
}
/** A part that was cut again prints as the one it was cut from, also after Undo and Redo: what is set for it goes along as it is now. */
function printsAlong(s: ReturnType<typeof useModel.getState>, was: ReturnType<typeof useModel.getState>): void {
  if (s.now === was.now && s.cutPlans === was.cutPlans) return;
  const pairs = heirsOf(was.now.parts, s.now.parts), subject = splitSubject(s.id), own = ownOf(subject), next = { ...own.parts };
  if (!pairs.length) return;
  for (const [a, b] of pairs) { const set = own.parts[a]; if (set) next[b] = set; else delete next[b]; }
  setOwn(subject, { ...own, parts: next });
}
/** Where parts and purge pieces of a model without a name were put goes to its name; null: they are forgotten. */
function placesAlong(from: string, to: string | null): void {
  const plates = platesOfHand(from), pieces = piecesOf(from);
  if (to && plates) putPlates(to, plates);
  if (plates) putPlates(from, null);
  for (const [part, at] of Object.entries(pieces)) { if (to) putPiece(to, part, at); putPiece(from, part, null); }
}
// Another model has other colours. A model that is not kept yet has no name, so what was changed for it moves along when it gets one.
useModel.subscribe((s, was) => {
  const nameless = splitSubject(null);
  if (s.phase !== was.phase && s.phase !== 'open') {
    useInks.setState(START);
    setOwn(nameless, NO_CHANGES);
    placesAlong(nameless, null);
    dropMarks(nameless);
  } else if (!was.id && s.id) {
    if (!isUnchanged(ownOf(nameless))) setOwn(splitSubject(s.id), ownOf(nameless));
    setOwn(nameless, NO_CHANGES);
    placesAlong(nameless, splitSubject(s.id));
    carryMarks(nameless, splitSubject(s.id), true);
  } else if (was.id && s.id && was.id !== s.id && s.phase === 'open') {
    // It goes on as a copy, because another window changed the one it was (`keep`).
    setOwn(splitSubject(s.id), ownOf(splitSubject(was.id)));
    carryMarks(splitSubject(was.id), splitSubject(s.id), false);
  }
  if (s.phase === 'open') printsAlong(s, was);
  // Opened with it, or taken back.
  if (s.phase === 'open' && (was.phase !== 'open' || s.lay.necks !== was.lay.necks)) useInks.setState((i) => (i.touch === !s.lay.necks ? i : { touch: !s.lay.necks, joinOk: null }));
  // Undo gives back whether Bambu Studio makes support, together with ours.
  if (s.phase === 'open' && s.lay.slicer !== was.lay.slicer) useInks.setState((i) => (i.noSupport === !s.lay.slicer ? i : { noSupport: !s.lay.slicer, joinOk: null }));
  // Opened with its filaments, chosen in "Paint with filaments", or taken back.
  if (s.phase === 'open' && (s.paint !== was.paint || was.phase !== 'open')) {
    const p = s.paint;
    if (p.way || namesBrands(p)) void loadVendorCatalog();
    useInks.setState((i) => ({ most: p.most ?? START.most, finish: p.finish ?? null, painted: p.painted ?? null, left: p.left ?? (i.left.length ? [] : i.left), chosen: p.chosen ?? (Object.keys(i.chosen).length ? {} : i.chosen), ...((p.on || p.way || p.hand) && { on: true }) }));
  }
});

/** The one search that goes on, for all that ask. */
let asking: { of: object; tidy: TidyColours; most: number; hand: Paint['hand'] } | null = null;
/** The colours of the parts as they are now, looked for as soon as they are asked for. */
export function useFoundInks(): InkChoice['found'] {
  const now = useModel((s) => s.now), tidy = useModel((s) => s.tidyColours), busy = useModel((s) => !!s.busy || s.phase !== 'open'), hand = useModel((s) => s.paint?.hand), { on, most, found } = useInks();
  useEffect(() => {
    if (!on || busy || (found?.of === now && found.tidy === tidy && found.most === most && found.hand === hand) || (asking?.of === now && asking.tidy === tidy && asking.most === most && asking.hand === hand)) return;
    const mine = (asking = { of: now, tidy, most, hand }), done = (inks: Ink[] | null, failed?: string): void => {
      if (asking !== mine) return;
      asking = null;
      // Another model since, or other parts: it is asked again.
      if (useModel.getState().now === now) useInks.setState({ found: { ...mine, inks, ...(failed !== undefined && { failed }) } });
    };
    inksOfModel(most).then((inks) => done(inks), (e: unknown) => done([], e instanceof Error ? e.message : String(e)));
  }, [on, busy, now, tidy, most, hand, found]);
  return found;
}
type Meeting = Awaited<ReturnType<typeof meetingOfModel>>;
const useMet = create<{ last: { of: object; tidy: TidyColours; most: number; hand: Paint['hand']; meets: Meeting } | null }>(() => ({ last: null }));
/** What meets on the figure as it is now, looked for once it is `wanted`. Null until it is there, and when it cannot be told. */
export function useMeeting(wanted: boolean): Meeting {
  const now = useModel((s) => s.now), tidy = useModel((s) => s.tidyColours), hand = useModel((s) => s.paint?.hand), busy = useModel((s) => !!s.busy || s.phase !== 'open'), most = useInks((s) => s.most), last = useMet((m) => m.last), fresh = last?.of === now && last.tidy === tidy && last.most === most && last.hand === hand;
  useEffect(() => {
    if (!wanted || busy || fresh) return;
    let gone = false;
    const keep = (meets: Meeting): void => { if (!gone) useMet.setState({ last: { of: now, tidy, most, hand, meets } }); };
    meetingOfModel(most).then(keep, () => keep(null));
    return () => { gone = true; };
  }, [wanted, busy, now, tidy, most, hand, fresh]);
  return fresh ? last.meets : null;
}
/** The colours that were found, while they are those of the parts as they are cleaned now: with others a colour of a part would have no filament in the file. */
export const inksNow = (found: InkChoice['found'], tidy: TidyColours): Ink[] | null => (found?.tidy === tidy ? found.inks : null);
/** How filaments are found as long as nothing is chosen in "Paint with filaments": from those at home when there are any. */
export const firstWay = (owned: number): PaintWay => ({ from: owned ? 'mine' : 'all', bambu: true, auto: true });
export function usePaintWay(): PaintWay | null {
  const way = useModel((s) => s.paint?.way), panel = useInks((s) => s.panel), owned = useOwned((o) => o.list.length > 0);
  return useMemo(() => way ?? (panel ? firstWay(owned ? 1 : 0) : null), [way, panel, owned]);
}
/** The filaments that are on the parts by hand. */
export function useHandInks(): HandInk[] {
  const paint = useModel((s) => s.paint), now = useModel((s) => s.now);
  return useMemo(() => (paint?.hand ? handInks(handNow({ paint, parts: now.parts, cuts: now.cuts })) : []), [paint?.hand, now]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** The filament of every colour. Null until the colours and the list of filaments are there. */
export function useInkPlan(): InkPlan[] | null {
  const way = usePaintWay(), vendors = usePrinting((p) => p.vendors), hand = useModel((s) => s.paint?.hand), fresh = useInks((s) => s.found?.hand) === hand, put = useHandInks();
  const tidy = useModel((s) => s.tidyColours), inks = useInks((s) => inksNow(s.found, tidy)), finish = useInks((s) => s.finish), chosen = useInks((s) => s.chosen), owned = useOwned((o) => o.list), catalog = usePrinting((p) => p.catalog);
  // With other brands in it, only once they are there: else the same colour would change its filament a moment later.
  const brands = useModel((s) => !!s.paint && namesBrands(s.paint)), ready = fresh && ((!way && !brands) || vendors === 'ready' || vendors === 'failed');
  return useMemo(() => (inks && catalog && ready ? planInks(inks.map((i) => i.hex), owned, catalog, finish, put.length ? chosenWith(chosen, put) : chosen, way) : null), [inks, catalog, owned, finish, chosen, put, way, ready]);
}

/** Painted, unless chosen otherwise, when the model is one part. */
export const paintedNow = (chosen: boolean | null, parts: number): boolean => chosen ?? parts === 1;

/** The colours that are needed, of those the model has now: one that was left out may be painted over since. */
export const neededOf = (plan: readonly InkPlan[], left: readonly string[]): InkPlan[] => plan.filter((p) => !left.includes(p.hex));
/** The colour that a part is printed in when it gets only one: the largest of the filament that covers most of it (as `filamentsOn`), one that was not left out. */
export function mainInks(inks: readonly Ink[], plan: readonly InkPlan[], parts: readonly { key: string }[], left: readonly string[]): Map<string, number> {
  const { all: to } = spoolsToPrint(plan, left);
  return new Map(parts.map(({ key }) => {
    const share = (i: number): number => inks[i]!.parts[key] ?? 0, all = new Map<number, number>();
    inks.forEach((_, i) => { if (to[i]) all.set(to[i]!, (all.get(to[i]!) ?? 0) + share(i)); });
    const most = [...all].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
    return [key, inks.map((_, i) => i).filter((i) => to[i] === most && !left.includes(plan[i]!.hex)).sort((a, b) => share(b) - share(a))[0] ?? 0];
  }));
}
/** So much of a part in other filaments is something one misses: the green of an eye, the stripes of a sleeve; less is a speck. */
const MISSED = 0.15;
/** With one filament for each part: those that have more colors than they print in. */
export function losingColors(inks: readonly Ink[], plan: readonly InkPlan[], parts: readonly { key: string }[], left: readonly string[]): string[] {
  const { all: to } = spoolsToPrint(plan, left), main = mainInks(inks, plan, parts, left);
  return parts.map((p) => p.key).filter((key) => {
    let own = 0, all = 0;
    inks.forEach((ink, i) => { const share = to[i] ? ink.parts[key] ?? 0 : 0; all += share; if (to[i] === to[main.get(key)!]) own += share; });
    return all > 0 && all - own >= MISSED * all;
  });
}
/** Where a filament still has to be chosen before the model can be printed (places in the plan). With one filament for each part, only the colour that the part gets counts. */
export function missingNow(plan: readonly InkPlan[], painted?: boolean): number[] {
  const { left, painted: chosen, found } = useInks.getState(), { now } = useModel.getState(), all = unchosen(plan, left);
  if (!all.length || (painted ?? paintedNow(chosen, now.parts.length)) || found?.of !== now || found.inks?.length !== plan.length) return all;
  const main = new Set(mainInks(found.inks, plan, now.parts, left).values());
  return all.filter((i) => main.has(i));
}
/** The same, for what is on the screen. */
export function useMissing(plan: readonly InkPlan[] | null): number[] {
  const now = useModel((s) => s.now), { left, painted, found } = useInks();
  return useMemo(() => (plan ? missingNow(plan) : []), [plan, now, left, painted, found]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** `nameOf`: what a colour is called there; else by its place in the list. */
export function missingWords(plan: readonly InkPlan[], missing: readonly number[], nameOf: (i: number) => string | undefined = () => undefined): string {
  const gone = [...new Set(missing.flatMap((i) => plan[i]!.gone ?? []))], names = missing.map((i) => nameOf(i) ?? `Color ${i + 1}`);
  return `Choose a filament first for ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]}.${gone.length ? ` Not in the list any more: ${gone.join(', ')}.` : ''}`;
}

/** What was changed on the Print page is remembered for each model. */
export { splitSubject };
/** All that the project is made from, except the parts: the same for looking at the plates and for saving. */
/** Another way to print the model than is chosen, to see what it would take. */
export interface OtherWay { order?: Order; shape?: PieceShape; painted?: boolean; strategy?: StrategyKind; nozzleMm?: number; /** The second nozzle prints no part, whatever is chosen. */ mainNozzle?: true; /** On another printer than the chosen one, and only some of the parts. */ printerId?: string; only?: PrintJob['only']; /** Which file of two for one printer: the small parts have the second. Over two printers nothing stays where it was put. */ file?: 0 | 1; /** Which parts of the figures printed together with this one; null: none. */ set?: SetAsk['which'] | null }
/** The roll for the contact layers in that file, and its number among the filaments of the job; null: it has none. Another printer can have another answer. */
export function contactIn(job: PrintJob | null, catalog: BambuCatalog): { roll: Spool; at: number } | null {
  const w = useInks.getState().contact, roll = job?.contact && w ? findSpool(catalog.filaments, w.productId, w.colour) : null;
  return roll ? { roll, at: job!.contact! } : null;
}
/** Whether something useful can stand in place of the prime tower: a whole figure in its colors, alone, on a printer that changes tools. Not with contact layers of another filament, which need the tower's order of layers. */
export const canUseTower = (catalog: BambuCatalog | null, printerId: string | null, { painted, parts, others, contact, tower }: { painted: boolean; parts: number; others: number; contact: boolean; tower: boolean }): boolean => painted && parts === 1 && !others && !contact && tower && !!(catalog && printerId && printerById(catalog, printerId)?.tools);
export function splitJob(catalog: BambuCatalog, plan: readonly InkPlan[], other: OtherWay = {}): PrintJob | null {
  const { left, most, painted: chosen, noSupport, touch, touchSeen, contact } = useInks.getState(), joined = joinOkNow(useInks.getState(), useModel.getState()), id = other.printerId ?? useSplitPrinter.getState().id, order = other.order ?? useOrder.getState().order, many = useModel.getState().now.parts.length, subject = splitSubject(useModel.getState().id), own = ownOf(subject), pieceAt = piecesOf(subject), paints = marksOf(subject);
  // Also when it was asked for with the colours of a moment ago.
  const { found } = useInks.getState();
  if (!id || !neededOf(plan, left).length || missingNow(plan, other.painted).length || (found && found.tidy !== useModel.getState().tidyColours)) return null;
  const { spools, to } = spoolsToPrint(plan, left), painted = other.painted ?? paintedNow(chosen, many), several = painted && many > 1, turns = several && order !== 'layers' && order !== 'plates' ? turnsOf(order, other.shape) : null;
  const filaments = spools.map((s): Omit<FilamentSlot, 'id'> => {
    const product = filamentById(catalog, s.productId)!;
    return slotFor(product, (s.code && colourByCode(product, s.code)) || product.colours.find((c) => c.name === s.colour) || null);
  });
  // Only where Bambu Studio makes support, layer by layer, and only one that comes off all these filaments again.
  const roll = !turns && !noSlicerNow(noSupport, useModel.getState().lay) ? contactOf(contact, useOwned.getState().list, spools, catalog, id) : null;
  if (roll) { const product = filamentById(catalog, roll.productId)!; filaments.push(slotFor(product, product.colours.find((c) => c.name === roll.colour) ?? null)); }
  const aside = leftOutOf(subject), set = other.set === null || painted ? {} : askSet(useFigureSet.getState().list, subject, other.set), byColour = many > 1 && !painted && !roll, shared = !!other.printerId && other.file === undefined, stays = byColour && !shared && !othersOf(useFigureSet.getState().list, subject).length ? staysIn(platesOfHand(subject), other.file ?? 0) : undefined;
  const wish = other.shape ?? useTowerUse.getState().use ?? undefined, keep = isUseful(wish) && canUseTower(catalog, id, { painted, parts: many, others: othersOf(useFigureSet.getState().list, subject).length, contact: !!roll, tower: own.all.enable_prime_tower !== '0' }) ? wish : null;
  return { catalog, printerId: id, filaments, ...(keep && { keep }), ...(byColour && { byColour: true }), ...(stays && { stays }), ...(many > 1 && { leave: { keys: aside.done, pegs: !aside.pegs } }), ...set, ...(roll && { contact: filaments.length }), ...((other.mainNozzle || !useSecondNozzle.getState().partsToo.includes(id)) && { mainNozzle: true }), most, to, colours: plan.map((p) => p.hex), painted, purgeMm3: turns?.purgeMm3, ...(turns?.shape && { shape: turns.shape }), ...(turns?.noPiece && { noPiece: true }), ...(turns && Object.keys(pieceAt).length > 0 && { pieceAt }), alone: several && order === 'plates', ...(several && order === 'layers' && awayOf(subject) && { away: awayNumber(awayOf(subject), spools) }), way: { ...splitWayFor(catalog, id, { ...useSplitWay.getState(), ...(other.strategy && { strategy: other.strategy }), ...(other.nozzleMm && { nozzleMm: other.nozzleMm }) }), own: own.all, parts: own.parts }, ...(Object.keys(paints).length > 0 && { paints }), ...(noSlicerNow(noSupport, useModel.getState().lay) && { noSupport: true }), ...(touch && { touch }), ...(touchSeen && { touchSeen }), ...(joined.length > 0 && { joinOk: joined }), ...(other.only && { only: other.only }) };
}

/** What stands in place of the prime tower the way things are chosen, or null: the usual tower, or none. */
export const keepNow = (catalog: BambuCatalog | null, plan: readonly InkPlan[] | null): UsefulShape | null => (catalog && plan && splitJob(catalog, plan)?.keep) || null;

/** The filaments that the model is painted with, for the 3D Editor: worked out as for "As printed", also when nothing is on screen that asked for them. Null as long as it has the colours of its file. */
export const filamentsNow = async (s = useModel.getState()): ReturnType<typeof filamentsOf> => (s.paint.on ? filamentsOf(s) : null);
/** The same, also while the model is shown in the colors of its file. */
async function filamentsOf(s: ReturnType<typeof useModel.getState>): Promise<{ print: InFilaments; slots: (Omit<FilamentSlot, 'id'> | null)[] } | null> {
  const { paint, now } = s;
  const most = paint.most ?? START.most, left = paint.left ?? [], hand = handOf(s), inks = await inksOfModel(most);
  const way = paint.way ?? (useInks.getState().panel ? firstWay(useOwned.getState().list.length) : null), catalog = ((way || namesBrands(paint)) && (await loadVendorCatalog())) || (await loadCatalog());
  if (!inks?.length) return null;
  if (!catalog) throw new Error('The list of filaments could not be loaded.');
  const plan = planInks(inks.map((i) => i.hex), useOwned.getState().list, catalog, paint.finish ?? null, chosenWith(paint.chosen, handInks(hand)), way), { spools, all } = spoolsToPrint(plan, left), bare = unchosen(plan, left);
  if (!spools.length && !bare.length) return null;
  return {
    print: { most, to: all, colours: plan.map((p) => p.hex), painted: paintedNow(paint.painted ?? null, now.parts.length), hand, hexes: [...spools.map((x) => x.hex), ...bare.map((i) => plan[i]!.hex.slice(0, 7))] },
    slots: [...spools.map((x) => { const product = filamentById(catalog, x.productId)!; return slotFor(product, (x.code && colourByCode(product, x.code)) || product.colours.find((c) => c.name === x.colour) || null); }), ...bare.map(() => null)],
  };
}

// The check before printing goes by them.
inksFrom(async (s) => (await filamentsOf(s))?.print ?? null);

/** A model that was painted in filaments (`was`) comes back as a new file: its triangles get the filaments they have in the design (`slots`, one for each of `inks`). A colour that was only matched there stays as it is. False when some could not go along. */
export async function paintFile(of: Uint16Array, inks: readonly { hex: string }[], slots: readonly (FilamentSlot | undefined)[], was: Paint): Promise<boolean> {
  const catalog = (await loadVendorCatalog()) ?? (await loadCatalog()), own = inks.map(({ hex }, i) => slots[i]?.hex.toLowerCase() === hex);
  const coats = slots.map((s, i) => {
    const p = s && own[i] ? catalog?.filaments.find((f) => (s.custom ? !!f.own && f.name === s.name : f.id === s.productId)) : null;
    return p?.colours.some((c) => c.name === s!.colourName) ? { productId: p.id, colour: s!.colourName, hex: inks[i]!.hex } : null;
  });
  if (coats.length > MOST_COATS) return false;
  const hand = await askModel((a) => a.coatFile(of, inks.map((i) => i.hex), coats));
  if (hand) setPaint({ ...(was.way && { way: was.way }), ...(was.most !== undefined && { most: was.most }), ...(was.finish && { finish: was.finish }), on: true, painted: true, ...(hand.coats.length > 0 && { hand: { 0: hand } }) });
  return !!hand && coats.every((c, i) => c || !own[i]);
}

/** What the words about the last file are about. */
const saidOf = (plan: readonly InkPlan[] | null): unknown[] => {
  const { left, painted, noSupport, touch, touchSeen, contact } = useInks.getState(), { now, lay, id } = useModel.getState();
  return [now, useSplitPrinter.getState().id, paintedNow(painted, now.parts.length), plan, left, useOrder.getState().order, usePieceShape.getState().shape, useTowerUse.getState().use, noSupport, touch, touchSeen, contact, contact && useOwned.getState().list, lay, useSplitWay.getState(), useSecondNozzle.getState().partsToo, ownOf(splitSubject(id)), piecesOf(splitSubject(id)), marksOf(splitSubject(id)), awayOf(splitSubject(id)), useModel.getState().tidyColours];
};
/** What was said about the last file, or null once something changed. */
export function useSaid(plan: readonly InkPlan[] | null): string | null {
  const said = useInks((s) => s.said);
  // Read again whenever one of them changes.
  useModel((s) => s.now); useModel((s) => s.lay); useModel((s) => s.tidyColours); useSplitPrinter(); useOrder(); usePieceShape(); useTowerUse(); useSplitWay(); useSecondNozzle(); useOwnPrint();
  useInks((s) => s.left); useInks((s) => s.painted); useInks((s) => s.noSupport); useInks((s) => s.touch); useInks((s) => s.touchSeen); useInks((s) => s.contact);
  useOwned((o) => o.list);
  const of = saidOf(plan);
  return said?.of.every((v, i) => v === of[i]) ? said.text : null;
}
/** The parts lie as on the plates, unless they were left there as they stand in the model. */
const onPlates = <T>(make: () => Promise<T>): Promise<T> => (leftOutOf(splitSubject(useModel.getState().id)).stand ? make() : asOnPlates(make));
/** Makes the project: the one way, from the Splitter and from the Print page, for saving it and for looking at its layers. */
export async function makeSplit(catalog: BambuCatalog, plan: readonly InkPlan[]): Promise<Made | null> {
  const of = saidOf(plan), made = await onPlates(async () => { const job = splitJob(catalog, plan); return job && makeProject(job); });
  return made && { files: made.files, told: () => { made.told(); setInks({ said: { of, text: made.text } }); } };
}
/** The parts for each of two printers, as a project of their own: all of them, or none. */
export async function makeShares(catalog: BambuCatalog, plan: readonly InkPlan[], others: readonly OtherWay[]): Promise<Made | null> {
  const all: Made[] = [];
  if (!(await onPlates(async () => { for (const other of others) { const job = splitJob(catalog, plan, other), made = job && (await makeProject(job)); if (!made) return false; all.push(made); } return true; }))) return null;
  return all.length ? { files: all.flatMap((m) => m.files), told: () => { for (const m of all) m.told(); } } : null;
}
export const saveSplit = async (catalog: BambuCatalog, plan: readonly InkPlan[]): Promise<void> => void (await saveMade(await makeSplit(catalog, plan)));
