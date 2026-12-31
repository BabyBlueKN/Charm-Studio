/**
 * My designs in one folder on the owner's computer (W-27, docs/design/PHONE_AND_COMPUTER.md, tools/designFolder.ts). Every design is
 * kept in this browser first, as always; when the server offers the folder it is copied there too. The list shows both. A design from
 * the folder is fetched when it is opened. Without the folder, or while it cannot be reached, everything else works as before.
 */
import { create } from 'zustand';
import { parseProject } from '@charm-studio/document';
import type { DesignCard } from '@charm-studio/persistence';
import { toast } from './app';
import { apartName, mergeDesigns, type ListedDesign } from './designList';
import { designs, inTurn, outside, same, type Older } from './designs';
import { ask, Told } from './sharedAsk';
import { shareLists } from './sharedLists';
import { movedApart, tabOfDesign } from './tabs';
import { onPhone } from './thisDevice';

/** After the last change (ms), and between two tries (ms). */
const SOON = 3000, AGAIN = 60_000;
interface Listed { designs: DesignCard[]; deleted: { id: string; version: string; at: number }[]; most: number }

interface Shared {
  /** The server has the folder. */
  offered: boolean;
  /** What is in it, as it was last seen; null until then. */
  folder: ReadonlyMap<string, DesignCard> | null;
  /** The last try got no answer. */
  away: boolean;
  /** Counts what changed, so that a list that is shown is read again. */
  turn: number;
}
export const useShared = create<Shared>(() => ({ offered: false, folder: null, away: false, turn: 0 }));
const changed = (s: Partial<Shared> = {}) => useShared.setState((was) => ({ ...s, turn: was.turn + 1 }));

/** Deleted here while the folder could not be told: which version was seen. */
const LEAVING = 'charm-studio:designs-leaving';
function leaving(): Record<string, string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(LEAVING) ?? '{}');
    return v && typeof v === 'object' ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}
/** False when there is no room to note it. */
function setLeaving(id: string, version: string | null): boolean {
  const all = leaving();
  if (version) all[id] = version;
  else delete all[id];
  try { localStorage.setItem(LEAVING, JSON.stringify(all)); return true; } catch { return false; }
}


let most = Infinity;
let deleted: Listed['deleted'] = [];
async function look(): Promise<ReadonlyMap<string, DesignCard>> {
  const got = await ask<Listed>('');
  most = got.most;
  deleted = got.deleted;
  const folder = new Map(got.designs.map((c) => [c.id, c]));
  changed({ folder, away: false });
  return folder;
}
function inFolder(card: DesignCard | null, id: string): void {
  const folder = new Map(useShared.getState().folder);
  if (card) folder.set(id, card);
  else folder.delete(id);
  changed({ folder });
}

let running: Promise<void> | null = null;
/** One more round after the one that runs. */
let once = false;

/** Versions the folder will never take: too big, or not readable there. Tried again after a reload. */
const refused = new Set<string>();
/** Versions there was no room for. Tried again in the next whole round, and told once until something is taken again. */
const noRoom = new Set<string>();
let fullTold = false;

/** True when the folder had another version, so that it is now beside this one. */
async function copyOne(id: string, again = false): Promise<boolean> {
  const d = await designs.read(id);
  if (!d || refused.has(d.card.version) || noRoom.has(d.card.version)) return false;
  const { copied, was: _, ...card } = d.card;
  const never = (why: string) => {
    refused.add(card.version);
    toast(`“${card.name}” ${why}. Save it as a file to have it elsewhere.`, 'warning', 9000);
    return false;
  };
  const mb = (n: number): number => Math.ceil(n / 2 ** 20), tooBig = `is too big for the folder on your computer: ${mb(d.text.length)} MB, and the most is ${mb(most)} MB`;
  if (d.text.length > most) return never(tooBig);
  try {
    await ask('/save', { card, from: copied ?? null, design: d.text });
  } catch (e) {
    if (!(e instanceof Told)) throw e;
    if (e.code === 413) return never(tooBig);
    if (e.code === 507) {
      noRoom.add(card.version);
      if (!fullTold) toast(`The folder on your computer is full, so “${card.name}” was not copied. Make room there, or save it as a file to have it elsewhere.`, 'warning', 9000);
      fullTold = true;
      return false;
    }
    if (e.code === 422) return never('could not be copied to your computer');
    if (e.code !== 409) throw e;
    // The same design under another version, for instance deleted here and brought back: one is enough.
    const theirs = await ask<{ card: DesignCard; design: string }>(`/${encodeURIComponent(id)}`).catch((x: unknown) => { if (x instanceof Told && x.code === 404 && !again) return null; throw x; });
    // Deleted there while this was on its way. What was made here since is nowhere else, so it stays, as when it had been deleted before.
    if (!theirs) return copyOne(id, true);
    if (copied !== theirs.card.version && same(parseProject(theirs.design), parseProject(d.text))) {
      await designs.setCopied(id, theirs.card.version);
      return copyOne(id);
    }
    // The folder has another version. That one stays, and this one goes on beside it.
    const phone = onPhone(), name = apartName(card.name, phone);
    const next = await inTurn(async () => {
      const link = await designs.moveApart(card, name);
      if (link) movedApart(card, link, name);
      return link;
    });
    if (!next) return true;
    changed();
    toast(`You also changed “${card.name}” on your ${phone ? 'computer' : 'phone'}. Both are in My designs. This one is now “${name}”.`, 'info', 9000);
    await copyOne(next.id);
    return true;
  }
  if (!(await designs.has(id))) {
    // Deleted here while it was on its way.
    if (setLeaving(id, card.version)) once = true; else await tellDeleted(id, card.version);
  }
  fullTold = false;
  await designs.setCopied(id, card.version);
  inFolder({ ...card, copied: card.version }, id);
  return false;
}

async function round(full: boolean): Promise<void> {
  if (full) noRoom.clear();
  const fresh = full || !useShared.getState().folder, folder = fresh ? await look() : useShared.getState().folder!;
  for (const [id, version] of Object.entries(leaving())) {
    await tellDeleted(id, version);
    setLeaving(id, null);
  }
  let conflict = false;
  for (const c of await designs.list()) {
    const gone = fresh && !folder.has(c.id) && c.version === c.copied;
    if (c.version !== c.copied) {
      if (await copyOne(c.id)) conflict = true;
    } else if (gone && deleted.some((d) => d.id === c.id && (d.version === c.version || d.at > Date.parse(c.savedAt)))) {
      // Deleted on the other device. While it is open here it stays.
      if (tabOfDesign(c.id) === null) await designs.removeCopied(c.id);
    } else if (gone) await copyOne(c.id);
  }
  // What the other device wrote is in the list too.
  if (conflict) await look();
  changed();
}

let again: ReturnType<typeof setTimeout> | undefined;
/** Copy what is not in the folder yet. `full`: also see what the other device did. Never throws. */
export function copyDesigns(full = true): Promise<void> {
  if (!useShared.getState().offered) return Promise.resolve();
  // One at a time in this window; what changed meanwhile goes in one more.
  if (running) { once = true; return running; }
  clearTimeout(again);
  const work = () => round(full).catch(() => {
    useShared.setState({ away: true });
    once = false;
    again = setTimeout(() => void copyDesigns(), AGAIN);
  });
  // And one at a time over the windows of this browser.
  running = (navigator.locks ? navigator.locks.request('charm-studio:designs-folder', work) : work()).then(() => undefined, () => undefined).then(() => {
    running = null;
    if (once) { once = false; return copyDesigns(false); }
  });
  return running;
}

/** Before a design is opened: the one in the folder, when it is not here or newer there. Tells when an earlier one is all there is here. */
async function bring(id: string): Promise<Older | void> {
  const { offered, folder } = useShared.getState();
  if (!offered) return;
  const here = (await designs.read(id))?.card;
  if (here && (here.version !== here.copied || (folder?.get(id)?.version ?? here.version) === here.version)) return;
  try {
    const got = await ask<{ card: DesignCard; design: string }>(`/${encodeURIComponent(id)}`);
    if (got.card.id !== id) throw new Error('The folder did not send the new copy.');
    if (got.card.version === here?.version) {
      // The list here can be older than the folder, after a save in another window.
      const now = (await look()).get(id)?.version;
      if (!now || now === got.card.version) return;
      throw new Error('The folder did not send the new copy.');
    }
    await designs.take(got.card, got.design, here?.version ?? null);
    // It was not here, so nothing here tells whether another window got it and deleted it meanwhile. First what is still to be told, then the folder:
    // a deletion that comes after this look finds the design here and takes it away itself.
    if (here) return;
    const going = leaving()[id] !== undefined, there = await look().catch(() => null);
    if (going || (there && !there.has(id))) await designs.removeCopied(id);
  } catch (e) {
    // Deleted on the other device meanwhile: there is no newer one.
    if (e instanceof Told && e.code === 404) return;
    // The earlier copy that is here opens, and it is said that it is one. Changes to it are kept beside the newer one.
    if (here) return { name: here.name, savedAt: here.savedAt, why: e instanceof TypeError || (e instanceof Error && /did not answer/.test(e.message)) ? null : e };
    throw new Error('It is on your computer, which cannot be reached now. Try again later.', { cause: e });
  }
}

const stays = (name: string | undefined, where: string): void => toast(`${name ? `“${name}”` : 'The design you deleted'} was changed since ${where}. The changed one stays in My designs.`, 'info', 9000);
/** Deletes this version. One that was changed on the other device since stays there, and is in the list again. */
async function tellDeleted(id: string, version: string): Promise<void> {
  try {
    await ask('/delete', { id, version });
    inFolder(null, id);
  } catch (e) {
    if (!(e instanceof Told && (e.code === 409 || e.code === 422))) throw e;
    if (e.code === 409) stays(useShared.getState().folder?.get(id)?.name, 'on your other device');
  }
}
/** Delete it here, and move it to the "deleted" folder on the computer, now or as soon as that can be reached. */
export async function deleteDesign(c: ListedDesign): Promise<void> {
  // Only what the person saw: a version from after that stays, here and in the folder.
  const there = useShared.getState().folder?.get(c.id)?.version, version = !there || there === c.version || there === c.copied ? there ?? c.copied : c.version;
  // Also while it is not known yet whether there is a folder: it was copied to one.
  // First of all: a deletion that is not noted would come back from there.
  if (version && !setLeaving(c.id, version)) await tellDeleted(c.id, version).catch((e: unknown) => { throw new Error('There is no room to note it for the folder on your computer, which cannot be reached now. Try again when it can.', { cause: e }); });
  if (!(await designs.remove(c.id, c.here ?? c.version))) {
    setLeaving(c.id, null);
    stays(c.name, 'in another window');
  }
  void copyDesigns(false);
}

/** The list of both, for My designs and the start page. */
export const allDesigns = async (): Promise<ListedDesign[]> => {
  const here = await designs.list(), { offered, folder } = useShared.getState();
  return offered ? mergeDesigns(here, folder ?? new Map(), leaving()) : here;
};

/** At the start of the app: is there a folder? The plain server, the dev server and the preview say no. */
export function startSharing(): () => void {
  const stop = new AbortController(), { signal } = stop;
  let soon: ReturnType<typeof setTimeout> | undefined;
  const now = () => void copyDesigns();
  // Set at once: the start waits for the answer, for a short time.
  let known: (offered: boolean) => void = () => undefined;
  const offers = new Promise<boolean>((done) => { known = done; });
  outside.refresh = async (id) => {
    if (!(await offers)) return;
    if (!useShared.getState().folder) await look();
    return bring(id);
  };
  void fetch('/__charm_status', { redirect: 'error', cache: 'no-store', signal }).then((r) => (r.ok ? r.json() : null)).then((s: { designs?: unknown; lists?: unknown } | null) => {
    if (signal.aborted || s?.designs !== true) return known(false);
    changed({ offered: true });
    known(true);
    if (s.lists === true) shareLists(signal);
    outside.bring = bring;
    outside.kept = () => { clearTimeout(soon); soon = setTimeout(() => void copyDesigns(false), SOON); };
    window.addEventListener('online', now, { signal });
    document.addEventListener('visibilitychange', () => {
      // A phone stops the page soon after another app is shown, so what waits goes now.
      if (document.visibilityState === 'hidden') { clearTimeout(soon); void copyDesigns(false); } else now();
    }, { signal });
    now();
  }).catch(() => known(false));
  return () => { stop.abort(); clearTimeout(soon); clearTimeout(again); };
}
