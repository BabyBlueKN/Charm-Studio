/**
 * The cookie on the phone page: where it comes from, its drawing at a size, and putting it in the open
 * design. The design is what counts: the page always shows what is in it.
 */
import type { Region } from '@charm-studio/contours';
import { setPartDefaults } from '@charm-studio/defaults';
import { commands, cutPieceOfSet, isEffectivelyLocked, type Project, type StampNode, type StampSettings, type TextNote } from '@charm-studio/document';
import * as A from '../state/actions';
import { docStore } from '../state/app';
import { reachSize } from '../state/setScale';
import { makeSize, sizedByLetters, sizeNow } from '../state/setSizes';
import { closeTab, useTabs } from '../state/tabs';
import { plainError, type PlainNote } from '../ui/plainIssues';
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
  removeThin?: boolean;
  /** `stamp`: its only cookie as it was opened; null when it has several, or none that can change here. */
  opened?: { stamp: StampNode | null };
}

type Artwork = StampNode['artwork'];
export interface Draft {
  artwork: Pick<Artwork, 'detail' | 'silhouette' | 'source' | 'detailHeights' | 'design'> & { text?: Artwork['text'] };
  /** All settings of the stamp, to draw the cookie, and those that change in a stamp that is there. */
  settings: StampSettings;
  changed?: Partial<StampSettings>;
  textNotes?: TextNote[];
  notes: PlainNote[];
  thin: Region[];
}
/** What can be shown before a cookie is finished: its lines as they were drawn. */
export interface Quick { detail: Region[]; silhouette: Region[]; settings: StampSettings }

/** Sizes this close (mm) are the same cookie. */
const SAME = 0.05;
export const near = (a: number | null, b: number | null): boolean => a === b || (a !== null && b !== null && Math.abs(a - b) < SAME);

let choices = 0;
export const source = (from: Omit<Source, 'key'>): Source => ({ ...from, key: ++choices });

/** The one cookie of a design whose size the phone can change: whole, and not locked. */
export function onlyCookie(p: Project): StampNode | null {
  const stamps = Object.values(p.nodes).filter((n): n is StampNode => n.kind === 'stamp'), only = stamps[0];
  if (stamps.length !== 1 || !only || cutPieceOfSet(p, only.id) || isEffectivelyLocked(p, only.id)) return null;
  // Lines of different heights without the pieces they belong to: from before pieces could be changed.
  return only.artwork.detailHeights && !only.artwork.design ? null : only;
}

/** A cookie as it was opened. */
export const asItIs = ({ artwork, settings }: StampNode): Draft => ({ artwork, settings, changed: { backing: settings.backing, recess: settings.recess }, notes: [], thin: [] });

/** Longest side of the finished stamp, as the size is asked for everywhere. */
export const cookieSize = async (n: StampNode): Promise<number> => (await sizeNow(n)).stamp;

/** Something went wrong with this cookie, in plain words. */
export function sorry(from: Source, e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  if (from.picture) return from.own ? ownError(message) : plainError(message);
  if (from.opened) return 'This cookie cannot be made in this size. Try a larger one.';
  return /^Try a name/.test(message) ? message : 'This cookie did not fit. Try a larger size or a shorter name.';
}
/** Messages of `readPicture` are for people already. */
const ownError = (message: string) => (/screenshot|not a picture/.test(message) ? message : plainError(message));

/** The cookie at a size, or null when it is no longer wanted. */
export async function draw(from: Source, mm: number, signal: AbortSignal, onQuick: (q: Quick) => void): Promise<Draft | null> {
  if (from.opened) return from.opened.stamp && resized(from.opened.stamp, mm, () => !signal.aborted);
  const made = await prepare({ shape: null, name: from.name, mm, ...(from.picture ? { picture: from.picture } : {}), removeThin: !!from.removeThin }, signal, onQuick);
  if (!made) return null;
  return { artwork: made.artwork, settings: made.settings, notes: made.notes.filter((n) => from.own || n.tone !== 'fixed'), thin: ('thin' in made && made.thin) || [] };
}

/** A cookie that was made before, made again in another size from the drawing it was opened with. */
async function resized(n: StampNode, mm: number, live: () => boolean): Promise<Draft | null> {
  const now = await sizeNow(n), words = sizedByLetters(n);
  if (!live()) return null;
  if (near(mm, now.stamp)) return asItIs(n);
  const at = (target: number) => makeSize(n, target, { now, thickenLetters: false, live });
  // Words are measured by the height of their letters, so that is what is tried until the cookie has the size.
  const made = await (words ? reachSize(mm, (target) => at(words.capHeightMm * (target / now.stamp))) : at(mm));
  if (!made) return null;
  const stop = made.notes.find((x) => x.severity === 'error');
  if (stop) throw new Error(stop.message);
  const notes: PlainNote[] = [
    ...(made.stillThin ? [{ tone: 'look' as const, text: 'Some lines are still too thin to print well, because there is no room to make them thicker.' }] : []),
    ...(made.narrowGaps ? [{ tone: 'look' as const, text: 'Some lines are very close together and may join when you press the dough.' }] : []),
  ];
  return { artwork: made.artwork, settings: { ...n.settings, ...made.settings }, changed: made.settings, textNotes: made.notes, notes, thin: [] };
}

/** A phone has no tabs: a design that made room for another one is in My designs, and leaves the memory. */
async function instead(open: () => Promise<void> | void): Promise<void> {
  const before = useTabs.getState().active, opened = open();
  await opened;
  if (useTabs.getState().active !== before) await closeTab(before);
}
export const openMine = (id: string): Promise<void> => instead(() => A.openDesign(id));
export const openFile = (file: File): Promise<void> => instead(() => A.openProjectFile(file));
/** An empty design with this name, at once. */
export function newDesign(name: string): void {
  void instead(A.newProject);
  A.renameProject(name);
}

/** A new design with this cookie in it. */
export function makeCookie(name: string, { artwork, settings }: Draft): string {
  newDesign(name);
  return commands.addCookieSet(docStore, { name, artwork, backing: { shape: settings.backing.shape }, ...setPartDefaults }).stampId;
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
