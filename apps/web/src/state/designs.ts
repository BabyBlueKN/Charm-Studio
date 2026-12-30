/**
 * "My designs" (W-38): the open design is kept in this browser by itself, under its own entry, so
 * starting or opening another one loses nothing. Saving a file stays the way to have it elsewhere.
 */
import { fileNameFor, isPiece, type Project, type SceneNode, UNTITLED } from '@charm-studio/document';
import { DesignLibrary, sameProject, setStep, stepOf, type DesignPicture, type KeptLink } from '@charm-studio/persistence';
import { splitResults } from '../split/splitResults';
import { drawPart } from '../ui/MeshPicture';
import { cookiePaths } from '../ui/PartPicture';
import { docStore, storage, toast, useApp } from './app';
import { tooLargeWords, withDetails } from './wording';

export const designs = new DesignLibrary(undefined, splitResults);

/** The folder has a newer version of a design, and it did not come: what is here is the earlier one. `why`: null when the computer cannot be reached. */
export interface Older { name: string; savedAt: string; why: unknown }
/** The folder on the owner's computer, when there is one (`sharedDesigns.ts`): fetch a design from it before it is opened, and hear that one was kept. */
export const outside: { bring: (id: string) => Promise<Older | void>; /** The same at the start, when what is in the folder is not known yet. */ refresh: (id: string) => Promise<Older | void>; kept: () => void } = { bring: async () => undefined, refresh: async () => undefined, kept: () => undefined };

/** Read a design of the list, wherever it is. With `older` it is not the one that the list shows: whoever uses it says so (`tellOlder`). */
export async function readDesign(id: string): Promise<(NonNullable<Awaited<ReturnType<DesignLibrary['open']>>> & { older?: Older }) | null> {
  const older = await outside.bring(id), d = await designs.open(id);
  return d && older ? { ...d, older } : d;
}
const day = (iso: string): string => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
/** Never an earlier copy in silence: which one it is, and a way to the newer one. */
export function tellOlder(id: string, { name, savedAt, why }: Older): void {
  const text = `“${name}” is here as it was on ${day(savedAt)}. A newer one is on your computer, `;
  toast(why === null ? `${text}which cannot be reached now.` : withDetails(`${text}but it did not open here.`, why), 'warning', 60_000, { label: 'Try again', run: () => void import('./newest').then((n) => n.tryNewer(id)) });
}

/** A document that is open in a tab: its entry, and the state of it that is safe in the library. */
export interface KeptState { epoch: number; link: KeptLink | null; safe: Project | null; told: boolean; /** From a snapshot without an entry. Another window's copy of it can be kept first. */ look?: boolean }
/** That of the document on screen (by load epoch). */
let open: KeptState = { epoch: -1, link: null, safe: null, told: false };

const here = () => {
  if (open.epoch !== docStore.loadEpoch) {
    open = { epoch: docStore.loadEpoch, link: null, safe: null, told: false };
    void storage.setKept(null);
  }
  return open;
};

/**
 * Call right after a document was loaded. `unchanged`: what is open is also somewhere else (a file, or
 * its entry), so it is only kept once it changes. `step`: that of the snapshot it was in.
 */
export function openedDesign(link: KeptLink | null, unchanged: boolean, step?: number): void {
  const at = step ?? (unchanged ? link?.step : undefined);
  if (at !== undefined) setStep(docStore.project, at);
  open = { epoch: docStore.loadEpoch, link, safe: unchanged ? docStore.project : null, told: false, look: !link && step !== undefined };
  // Only for the snapshots to come: the one that is stored is of another state.
  void storage.setKept(link);
}

/** For a tab that is set aside: what is known about the document on screen. Saves that are still running go on in it. */
export const keptState = (): KeptState => here();
/** Call right after a document that was set aside was resumed. */
export function resumeKept(k: KeptState): void {
  open = k;
  open.epoch = docStore.loadEpoch;
  void storage.setKept(k.link);
}

export const openDesignId = (): string | null => (open.epoch === docStore.loadEpoch ? open.link?.id ?? null : null);

const COUNTED: [SceneNode['kind'], string, string][] = [['stamp', 'stamp', 'stamps'], ['cutter', 'cutter', 'cutters'], ['handle', 'handle', 'handles'], ['lockPart', 'lock part', 'lock parts']];

/** "3 stamps, 1 cutter and 1 handle", or the number of parts. */
export function aboutDesign(p: Project): string {
  const nodes = p.rootIds.map((id) => p.nodes[id]!);
  const words = COUNTED.flatMap(([kind, one, many]) => { const n = nodes.filter((x) => x.kind === kind).length; return n ? [`${n} ${n === 1 ? one : many}`] : []; });
  const other = nodes.filter((x) => !COUNTED.some(([kind]) => kind === x.kind)).length;
  if (other) words.push(words.length ? `${other} more` : `${other} ${other === 1 ? 'part' : 'parts'}`);
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0] ?? 'Empty';
}

/** A piece made by the 3D Splitter is still the part it was cut from, for a name and a picture. */
function wholeOf(p: Project, n: SceneNode): SceneNode {
  while (n.kind === 'group' && isPiece(n)) n = p.nodes[n.childIds[0]!]!;
  return n;
}

/** The name the user gave it, or that of its cookies, as its file is called. */
export function designName(p: Project): string {
  if (p.name !== UNTITLED) return p.name;
  const nodes = p.rootIds.map((id) => wholeOf(p, p.nodes[id]!));
  return nodes.filter((n) => n.kind === 'stamp').length > 1 ? fileNameFor(p) : firstName(nodes);
}
const firstName = (nodes: Project['nodes'][string][]): string => (nodes.find((n) => n.kind === 'stamp') ?? nodes[0])?.name.replace(/ stamp$/i, '') || UNTITLED;

const W = 220, H = 150;
type Shapes = Pick<ReturnType<typeof useApp.getState>, 'results' | 'meshes'>;
function pictureOf(p: Project, { results, meshes }: Shapes): DesignPicture | null {
  const nodes = p.rootIds.map((id) => p.nodes[id]!).filter((n) => n.visible);
  const stamp = nodes.map((n) => wholeOf(p, n)).find((n) => n.kind === 'stamp');
  if (stamp?.kind === 'stamp') return { kind: 'cookie', ...cookiePaths(stamp) };
  for (const n of nodes) {
    const key = results.get(n.id)?.meshKey, mesh = key ? meshes.get(key) : undefined;
    if (!mesh) continue;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    c.getContext('2d')?.putImageData(new ImageData(drawPart(mesh, n.color, W, H), W, H), 0, 0);
    return { kind: 'image', url: c.toDataURL('image/png') };
  }
  return null;
}

export const same = sameProject;
/** The entry that has just this already, for instance from a start that was broken off right after keeping it. */
export async function entryWith(p: Project): Promise<KeptLink | null> {
  // One of several names was kept under the first of them until 2026-12-29.
  const names = [designName(p), firstName(p.rootIds.map((id) => wholeOf(p, p.nodes[id]!)))];
  for (const c of (await designs.list()).filter((x) => names.includes(x.name))) {
    const other = await designs.open(c.id).catch(() => null);
    if (other && same(other.project, p)) return other.link;
  }
  return null;
}

/** One at a time, so a write always knows the version before it. */
let queue: Promise<unknown> = Promise.resolve();

/** Between two writes, never during one. */
export function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work);
  queue = next.catch(() => undefined);
  return next;
}

/** When everything that is being kept now has been written, so a list read after it is complete. */
export const allKept = (): Promise<unknown> => queue;

/** Keep the open design as it is now. False when it has changes that could not be kept. `quiet`: the one who asks says so. */
export function keepDesign(quiet = false): Promise<boolean> {
  return keepState(here(), docStore.project, false, quiet);
}

/** Keep one document as it is now, also when another one is on screen by the time it is written. */
export function keepState(at: KeptState, project: Project, /** It leaves the screen or its tab closes. `aside`: it stays in its tab, and did not change since it was copied. */ leaving: boolean | 'aside' = false, quiet = false): Promise<boolean> {
  const { results, meshes } = useApp.getState();
  const next = queue.then(async () => {
    // A copied tab that did not change has no entry: nothing to do while the original's is still the same.
    if (!leaving || !at.link?.copy) return;
    // Nor when the original's was deleted: that was meant for all of it that nobody changed. Looked at last, so that a deletion between the two is seen.
    const there = leaving === 'aside' ? null : await entryWith(project).catch(() => null);
    if ((leaving === 'aside' || at.safe === project) && await designs.originalGone(at.link).catch(() => false)) at.safe = project;
    else if (!there) at.safe = null;
  }).then(() => keepNow(at, project, { results, meshes }, quiet));
  queue = next;
  return next;
}

async function keepNow(at: KeptState, project: Project, shapes: Shapes, quiet: boolean): Promise<boolean> {
  // Nothing to keep. What was there before everything was deleted stays in the list.
  if (project.rootIds.length === 0) return true;
  if (at.look && !at.link) {
    const there = await entryWith(project).catch(() => null);
    if (there) { at.link = there; at.safe = project; if (open === at && docStore.loadEpoch === at.epoch) await storage.setKept(there); }
  }
  at.look = false;
  if (at.safe === project) {
    // The same as then, perhaps by Undo.
    if (at.link) void storage.markKept((at.link = { ...at.link, step: stepOf(project) }), project.id);
    return true;
  }
  try {
    let picture: DesignPicture | null = null;
    try { picture = pictureOf(project, shapes); } catch { /* a design without a picture is still kept */ }
    const { link, apart } = await designs.keep(project, { name: designName(project), about: aboutDesign(project), picture }, at.link);
    at.link = link;
    at.safe = project;
    at.told = false;
    if (open === at && docStore.loadEpoch === at.epoch) await storage.setKept(link, project.id); else await storage.markKept(link, project.id);
    outside.kept();
    if (apart) toast('You also changed this design in another window. Both are in My designs.', 'info', 7000);
    return true;
  } catch (e) {
    const inSmallStore = storage.backUp(project, false, at.link);
    if (quiet) return false;
    // Once is enough, unless this change is nowhere at all.
    if (!at.told || !inSmallStore) toast(tooLargeWords(e) ?? withDetails('This design could not be kept in My designs. Save it as a file to be safe.', e), 'warning', 9000);
    at.told = true;
    return false;
  }
}

/** Before another document replaces this one: keep it, also what changed while it was being kept. */
export async function keepBeforeLeaving(): Promise<boolean> {
  for (let i = 0; i < 3; i++) {
    if (!(await keepState(here(), docStore.project, i === 0))) return false;
    if (docStore.project.rootIds.length === 0 || here().safe === docStore.project) return true;
  }
  return false;
}
