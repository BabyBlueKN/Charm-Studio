/**
 * "My designs" (W-38): the open design is kept in this browser by itself, under its own entry, so
 * starting or opening another one loses nothing. Saving a file stays the way to have it elsewhere.
 */
import { type Project, type SceneNode, UNTITLED } from '@charm-studio/document';
import { DesignLibrary, type DesignPicture, type KeptLink } from '@charm-studio/persistence';
import { drawPart } from '../ui/MeshPicture';
import { cookiePaths } from '../ui/PartPicture';
import { docStore, storage, toast, useApp } from './app';
import { withDetails } from './wording';

export const designs = new DesignLibrary();

/** The open document (by load epoch), its entry, and the revision that is safe in the library. */
let open: { epoch: number; link: KeptLink | null; safe: number; told: boolean } = { epoch: -1, link: null, safe: -1, told: false };

const here = () => {
  if (open.epoch !== docStore.loadEpoch) {
    open = { epoch: docStore.loadEpoch, link: null, safe: -1, told: false };
    void storage.setKept(null);
  }
  return open;
};

/**
 * Call right after a document was loaded. `unchanged`: what is open is also somewhere else (a file, or
 * its entry), so it is only kept once it changes.
 */
export function openedDesign(link: KeptLink | null, unchanged: boolean): void {
  open = { epoch: docStore.loadEpoch, link, safe: unchanged ? docStore.revision : -1, told: false };
  void storage.setKept(link, docStore.project.id);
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

/** The name the user gave it, or that of its first cookie. */
export function designName(p: Project): string {
  if (p.name !== UNTITLED) return p.name;
  const nodes = p.rootIds.map((id) => p.nodes[id]!);
  const first = nodes.find((n) => n.kind === 'stamp') ?? nodes[0];
  return first?.name.replace(/ stamp$/i, '') || UNTITLED;
}

const W = 220, H = 150;
function pictureOf(p: Project): DesignPicture | null {
  const nodes = p.rootIds.map((id) => p.nodes[id]!).filter((n) => n.visible);
  const stamp = nodes.find((n) => n.kind === 'stamp');
  if (stamp?.kind === 'stamp') return { kind: 'cookie', ...cookiePaths(stamp) };
  const { results, meshes } = useApp.getState();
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

/** One at a time, so a write always knows the version before it. */
let queue: Promise<unknown> = Promise.resolve();

/** Keep the open design as it is now. False when it has changes that could not be kept. */
export function keepDesign(): Promise<boolean> {
  const next = queue.then(keepNow);
  queue = next;
  return next;
}

async function keepNow(): Promise<boolean> {
  const at = here(), project = docStore.project, revision = docStore.revision;
  // Nothing to keep. What was there before everything was deleted stays in the list.
  if (project.rootIds.length === 0 || at.safe === revision) return true;
  try {
    let picture: DesignPicture | null = null;
    try { picture = pictureOf(project); } catch { /* a design without a picture is still kept */ }
    const { link, apart } = await designs.keep(project, { name: designName(project), about: aboutDesign(project), picture }, at.link);
    at.link = link;
    at.safe = revision;
    if (open === at && docStore.loadEpoch === at.epoch) void storage.setKept(link, project.id);
    if (apart) toast('You also changed this design in another window. Both are in My designs.', 'info', 7000);
    return true;
  } catch (e) {
    if (!at.told) toast(withDetails('This design could not be kept in My designs. Save it as a file to be safe.', e), 'warning', 9000);
    at.told = true;
    return false;
  }
}

/** Before another document replaces this one: keep it, also what changed while it was being kept. */
export async function keepBeforeLeaving(): Promise<boolean> {
  for (let i = 0; i < 3; i++) {
    if (!(await keepDesign())) return false;
    if (docStore.project.rootIds.length === 0 || here().safe === docStore.revision) return true;
  }
  return false;
}
