/**
 * The cookie on the phone page: where it comes from, its drawing at a size, and putting it in the open
 * design. The design is what counts: the page always shows what is in it, and every change goes through
 * the same commands as on the computer.
 */
import type { AreaEdit, Region } from '@charm-studio/contours';
import { designArtwork } from '@charm-studio/contours';
import { setPartDefaults } from '@charm-studio/defaults';
import { commands, cutPieceOfSet, isEffectivelyLocked, type Project, type StampNode, type StampSettings, type TextNote } from '@charm-studio/document';
import type { ProcessResult } from '../contours/client';
import * as A from '../state/actions';
import { docStore } from '../state/app';
import { designOf } from '../state/designOf';
import { setPieceHeight } from '../state/designOps';
import { keptState, resumeKept } from '../state/designs';
import { reachSize } from '../state/setScale';
import { makeSize, sizedByLetters, sizeNow } from '../state/setSizes';
import { closeTab, loadEmpty, useTabs } from '../state/tabs';
import { initialSettings } from '../ui/artworkImport';
import { plainError, type PlainNote } from '../ui/plainIssues';
import { pictureDepth } from '../ui/simpleParts';
import { useShared } from '../state/sharedDesigns';
import { prepare } from './prepare';

/** Where a cookie comes from: a drawing, a design that was made before, or else its name written on it. */
export interface Source {
  /** New for every choice, so the same shape chosen twice is two cookies, and one in another size is still the same. */
  key: number;
  name: string;
  picture?: () => Promise<File>;
  /** Address of the picture as it was chosen, to show until its lines are found. */
  preview?: string;
  /** The drawing is the person's own: say what was put right in it. */
  own?: boolean;
  /** It was in the design already, so there is only the drawing on its stamp. */
  opened?: boolean;
}

/** How a picture is read: the same choices, with the same usual values, as on the picture page of the computer. */
export interface Reading { smoothing: number; extraOutlineMm: number; removeThin: boolean; edits: AreaEdit[] }
export const usualReading = (): Reading => {
  const { smoothing, extraOutlineMm, removeThin } = initialSettings();
  return { smoothing, extraOutlineMm, removeThin, edits: [] };
};

/** A cookie as somebody wants it. */
export interface Want { from: Source; mm: number; reading: Reading }

type Artwork = StampNode['artwork'];
/** The picture as it was read, to show it before and after and to take areas out of it. */
export interface Traced { result: ProcessResult; file: File; kind: 'png' | 'svg' }
export interface Draft {
  artwork: Pick<Artwork, 'detail' | 'silhouette' | 'source' | 'detailHeights' | 'design'> & { text?: Artwork['text'] };
  /** All settings of the stamp, to draw the cookie, and those that change in a stamp that is there. */
  settings: StampSettings;
  changed?: Partial<StampSettings>;
  textNotes?: TextNote[];
  notes: PlainNote[];
  thin: Region[];
  traced?: Traced;
}
/** What can be shown before a cookie is finished: its lines as they were drawn. */
export interface Quick { detail: Region[]; silhouette: Region[]; settings: StampSettings }

/** Sizes this close (mm) are the same cookie. */
const SAME = 0.05;
export const near = (a: number | null, b: number | null): boolean => a === b || (a !== null && b !== null && Math.abs(a - b) < SAME);

let choices = 0;
export const source = (from: Omit<Source, 'key'>): Source => ({ ...from, key: ++choices });

/** The one cookie of a design that the phone can change: whole, and not locked. */
export function onlyCookie(p: Project): StampNode | null {
  const stamps = Object.values(p.nodes).filter((n): n is StampNode => n.kind === 'stamp'), only = stamps[0];
  if (stamps.length !== 1 || !only || cutPieceOfSet(p, only.id) || isEffectivelyLocked(p, only.id)) return null;
  // Lines of different heights without the pieces they belong to: from before pieces could be changed.
  return only.artwork.detailHeights && !only.artwork.design ? null : only;
}

// ---------------------------------------------------------------- what the drawing on a stamp was made from

export interface Made extends Want {
  notes: PlainNote[];
  thin: Region[];
  traced?: Traced;
  /** Made in this size from a drawing that was there before: that one, so the next size does not start from a changed copy. */
  base?: { stamp: StampNode; backing: string; recess: string };
}
/** By what is drawn: Undo brings back an equal drawing, not the same object. */
const made = new Map<string, Made>();
const prints = new WeakMap<Artwork, string>();
function printOf(a: Artwork): string {
  let print = prints.get(a);
  if (!print) {
    let h = 2166136261, n = 0;
    for (const rs of [a.detail, a.silhouette]) for (const g of rs) for (const ring of [g.outer, ...g.holes]) for (const [x, y] of ring) {
      h = Math.imul(h ^ Math.round(x * 1e4), 16777619);
      h = Math.imul(h ^ Math.round(y * 1e4), 16777619);
      n++;
    }
    prints.set(a, (print = `${h >>> 0}:${n}:${JSON.stringify([a.text, a.detailHeights, a.source?.fileName])}`));
  }
  return print;
}
/** So many drawings are remembered: enough to go back some steps, and little for a phone to hold. */
const REMEMBERED = 30;
export function remember(n: StampNode, m: Made): void {
  const key = printOf(n.artwork);
  made.delete(key);
  made.set(key, m);
  for (const old of made.keys()) if (made.size > REMEMBERED) made.delete(old);
}
let last: { epoch: number; n: StampNode } | null = null;
/** The page opens again: what was done to the drawing meanwhile, in the computer layout, is not known here. */
export const startOver = (): void => { last = null; };
/**
 * Known only for what was drawn on this page since it was opened. A change of the drawing by another command
 * (words that were added, another height) leaves the picture it came from as it was.
 */
export function madeFrom(n: StampNode): Made | undefined {
  let known = made.get(printOf(n.artwork));
  const before = last?.epoch === docStore.loadEpoch && last.n.id === n.id ? made.get(printOf(last.n.artwork)) : undefined;
  if (!known && before) {
    const { base: _, ...rest } = before;
    // Words with another font or size are only in the design.
    known = n.artwork.text ? { ...rest, from: { ...rest.from, opened: true } } : rest;
    remember(n, known);
  }
  if (known) last = { epoch: docStore.loadEpoch, n };
  return known;
}

// ---------------------------------------------------------------- drawing

/** Something went wrong with this cookie, in plain words. */
export function sorry(from: Source, e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  if (from.picture) return from.own ? ownError(message) : plainError(message);
  if (from.opened) return 'This cookie cannot be made in this size. Try a larger one.';
  return /^Try a name/.test(message) ? message : 'This cookie did not fit. Try a larger size or a shorter name.';
}
/** Messages of `readPicture` are for people already. */
const ownError = (message: string) => (/screenshot|not a picture/.test(message) ? message : plainError(message));

/** The cookie as it is wanted, or null when it is no longer wanted. `n`: the stamp that gets it, when there is one. */
export async function draw(want: Want, n: StampNode | null, signal: AbortSignal, onQuick: (q: Quick) => void): Promise<Draft | null> {
  const { from, mm, reading } = want, was = n && madeFrom(n), live = () => !signal.aborted;
  // Where a design from before came from is not known: it is only in the stamp.
  if (n && from.opened) return resized(n, mm, live);
  const { edits, ...how } = reading;
  const drawn = await prepare({ shape: null, name: from.name, mm, ...(from.picture ? { picture: from.picture } : {}), reading: how, edits, ...(n ? { stamp: n.settings } : {}) }, signal, onQuick);
  if (!drawn) return null;
  const draft: Draft = { artwork: drawn.artwork, settings: drawn.settings, notes: drawn.notes.filter((x) => from.own || x.tone !== 'fixed'), thin: ('thin' in drawn && drawn.thin) || [], ...('traced' in drawn && drawn.traced ? { traced: drawn.traced } : {}) };
  return n?.artwork.design ? withWords(draft, n, was ? mm / was.mm : 1) : draft;
}

/** The new drawing with the words that are on the stamp now, in their places. */
function withWords(draft: Draft, n: StampNode, k: number): Draft {
  const old = n.artwork.design!, words = old.entities.filter((e) => e.source?.origin === 'text');
  const d = structuredClone(designOf({ ...n, artwork: { detail: draft.artwork.detail, silhouette: draft.artwork.silhouette, source: draft.artwork.source, text: null } }));
  setPieceHeight(d, d.entities.map((e) => e.id), pictureDepth(n).max);
  for (const e of structuredClone(words)) {
    if (!d.treatments.some((t) => t.id === e.treatmentId)) d.treatments.push(structuredClone(old.treatments.find((t) => t.id === e.treatmentId)!));
    if ('outer' in e && k !== 1) for (const c of [e.outer, ...e.holes]) for (const s of c.segments) s.start = [s.start[0] * k, s.start[1] * k];
    d.entities.push(e);
  }
  const made = designArtwork(d), stop = made.issues.find((i) => i.severity === 'error');
  if (stop) throw new Error(stop.message);
  return { ...draft, artwork: { ...draft.artwork, detail: made.detail, silhouette: made.silhouette, detailHeights: made.detailHeights, design: d } };
}

const placed = (s: StampSettings) => ({ backing: JSON.stringify(s.backing), recess: JSON.stringify(s.recess) });

/** The drawing on a stamp in another size, from the drawing it had when it was opened. */
async function resized(now: StampNode, mm: number, live: () => boolean): Promise<Draft | null> {
  const before = madeFrom(now)?.base, same = placed(now.settings);
  const n = before && before.backing === same.backing && before.recess === same.recess
    ? { ...now, artwork: before.stamp.artwork, settings: { ...now.settings, backing: before.stamp.settings.backing, recess: before.stamp.settings.recess } } : now;
  const size = await sizeNow(n), words = sizedByLetters(n);
  if (!live()) return null;
  if (near(mm, size.stamp)) return { artwork: n.artwork, settings: n.settings, changed: { backing: n.settings.backing, recess: n.settings.recess }, notes: [], thin: [] };
  const at = (target: number) => makeSize(n, target, { now: size, thickenLetters: false, live });
  // Words are measured by the height of their letters, so that is what is tried until the cookie has the size.
  const made = await (words ? reachSize(mm, (target) => at(words.capHeightMm * (target / size.stamp))) : at(mm));
  if (!made) return null;
  const stop = made.notes.find((x) => x.severity === 'error');
  if (stop) throw new Error(stop.message);
  const notes: PlainNote[] = [
    ...(made.stillThin ? [{ tone: 'look' as const, text: 'Some lines are still too thin to print well, because there is no room to make them thicker.' }] : []),
    ...(made.narrowGaps ? [{ tone: 'look' as const, text: 'Some lines are very close together and may join when you press the dough.' }] : []),
  ];
  return { artwork: made.artwork, settings: { ...n.settings, ...made.settings }, changed: made.settings, textNotes: made.notes, notes, thin: [] };
}

// ---------------------------------------------------------------- the open design

/** A phone has no tabs: a design that made room for another one is in My designs, and leaves the memory. */
async function instead(open: () => Promise<void> | void): Promise<void> {
  const before = useTabs.getState().active, opened = open();
  await opened;
  if (useTabs.getState().active !== before) await closeTab(before);
}
export const openMine = (id: string): Promise<void> => instead(() => A.openDesign(id));
export const openFile = (file: File): Promise<void> => instead(() => A.openProjectFile(file));
/**
 * The name of a design that has nothing in it yet. Not a step to undo: with one before it, putting the new cookie
 * on the plate would be a step of its own, and Undo would seem to do nothing.
 */
const nameIt = (name: string): void => { if (name.trim()) docStore.transact('Name', (d) => { d.name = name.trim().slice(0, 120); }, { untracked: true }); };
/** An empty design with this name, at once. */
export function newDesign(name: string): void {
  void instead(A.newProject);
  nameIt(name);
}

/** The cookie that was made here last: Undo stops there, not at an empty design. */
let begun: { epoch: number; mark: object | undefined; /** It stays, changed or not. */ saved: boolean } | null = null;
const isBegun = () => begun?.epoch === docStore.loadEpoch;
export const canUndo = (): boolean => docStore.canUndo() && !(isBegun() && docStore.stepsSince(begun!.mark) === 0);
/** Nobody changed or saved it: only looked at. With the shared folder on it is on the computer too, where someone may count on it. */
export const onlyLookedAt = (): boolean => isBegun() && !useShared.getState().offered && !begun!.saved && !docStore.canRedo() && docStore.stepsSince(begun!.mark) === 0;
/** A file was made of it, so it stays. */
export const wasSaved = (): void => { if (isBegun()) begun!.saved = true; };

/**
 * A design with this cookie in it. It takes the place of one that was only looked at, so trying shapes does not fill My designs.
 * `own`: a picture or a name of the person's own. That cannot be picked again with one tap, so it is always kept, without a question.
 */
export function makeCookie(name: string, { artwork, settings }: Draft, own = false): string {
  if (onlyLookedAt()) {
    const kept = keptState();
    loadEmpty();
    resumeKept(kept);
    nameIt(name);
  } else newDesign(name);
  const { stampId } = commands.addCookieSet(docStore, { name, artwork, backing: { shape: settings.backing.shape }, ...setPartDefaults });
  begun = { epoch: docStore.loadEpoch, mark: docStore.historyMark(), saved: own };
  return stampId;
}

let changes = 0;
/** The cookie of the open design gets another drawing. Its cutter follows, and its parts keep their colours. */
export function changeCookie(id: string, { artwork: a, changed = {}, textNotes = [] }: Draft): void {
  const coalesceKey = `phone-size-${++changes}`;
  if (a.design) {
    const [issue] = commands.setStampDesign(docStore, id, a.design, { coalesceKey, generated: { detail: a.detail, silhouette: a.silhouette, detailHeights: a.detailHeights ?? [] } });
    if (issue) throw new Error(issue.message);
  } else if (a.text) commands.setText(docStore, id, { text: a.text, regions: a.detail, notes: textNotes }, coalesceKey);
  else commands.replaceStampArtwork(docStore, id, { detail: a.detail, silhouette: a.silhouette, source: a.source });
  if (Object.keys(changed).length) commands.setStampSettings(docStore, id, changed, coalesceKey);
}

/** Put a drawing in the design and keep in mind what it was made from. */
export function commit(want: Want, draft: Draft, n: StampNode | null): void {
  const id = n?.id ?? makeCookie(want.from.name, draft, want.from.own || !want.from.picture), was = n && madeFrom(n);
  if (n) changeCookie(n.id, draft);
  const now = docStore.project.nodes[id];
  if (now?.kind !== 'stamp') return;
  const base = !n || !(want.from.opened || n.artwork.design) ? undefined : { stamp: was?.base?.stamp ?? n, ...placed(now.settings) };
  const traced = draft.traced ?? was?.traced;
  remember(now, { ...want, notes: draft.notes, thin: draft.thin, ...(traced ? { traced } : {}), ...(base && !draft.traced ? { base } : {}) });
}
