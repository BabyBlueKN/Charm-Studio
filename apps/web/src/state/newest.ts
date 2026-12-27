/**
 * Which state of a design is opened as the app starts: its last snapshot, or the one in My designs. The one that has everything the other
 * has, by the steps of the window (`steps.ts` in packages/persistence), never by the clock. When neither is sure to, both are kept, and a line
 * says so; only which of the two is on screen then goes by time. Nothing is ever written over a state that was not looked at.
 */
import { modelingDefaults } from '@charm-studio/defaults';
import { parseProject, serializeProject, type Project } from '@charm-studio/document';
import { hasMore, type KeptLink, type RecoveryInfo } from '@charm-studio/persistence';
import { restoreSnapshot } from './actions';
import { docStore, storage, toast } from './app';
import { aboutDesign, designName, designs, inTurn, keepDesign, keptState, openDesignId, outside, readDesign } from './designs';
import { turnedSince, type Saved } from './tabs';
import { withDetails } from './wording';

/** `safe`: My designs has it just so. */
export interface Opened { project: Project; kept?: KeptLink; step?: number; safe: boolean }

const same = (a: Project, b: Project): boolean => serializeProject(a) === serializeProject(b);
const keepBeside = (p: Project, link: KeptLink | null): Promise<KeptLink> => inTurn(async () => (await designs.keep(p, { name: designName(p), about: aboutDesign(p), picture: null }, link)).link);
/** Its next writing becomes an entry of its own, whatever is in My designs. */
const apart = (link: KeptLink): KeptLink => ({ ...link, version: '' });

/** `s`: a snapshot, with the entry of My designs it belongs to. */
export async function newest(s: RecoveryInfo): Promise<Opened> {
  const mine: Opened = { project: s.project, safe: false, ...(s.kept && { kept: s.kept }), ...(s.step !== undefined && { step: s.step }) };
  if (!s.kept) return mine;
  await freshened(s.kept.id);
  try {
    const d = await designs.read(s.kept.id);
    if (!d) return mine;
    const project = parseProject(d.text), theirs: Opened = { project, kept: { id: d.card.id, version: d.card.version, step: 0 }, step: 0, safe: true }, more = hasMore(s);
    if (!project.rootIds.length) return mine;
    if (more === 'no' || same(s.project, project)) return theirs;
    // Nobody wrote it since this window did, so the snapshot goes on from it.
    if (more === 'yes' && d.card.version === s.kept.version) return mine;
    // Another window or device went on with it, or nothing says which came later.
    const link = await keepBeside(s.project, null);
    await storage.markSafe(s, link).catch(() => undefined);
    const later = d.card.savedAt > s.savedAt;
    toast(`“${d.card.name}” was also changed in another place. ${later ? 'That one is open, and the one from here is' : 'The one from here is open, and the other one is'} in My designs too.`, 'info', 9000);
    return later ? theirs : { project: s.project, kept: link, ...(link.step !== undefined && { step: link.step }), safe: true };
  } catch {
    return { ...mine, kept: apart(s.kept) }; // My designs cannot be read or written now: what is in it stays, and this goes beside it later
  }
}

/** Puts a snapshot that is not opened in My designs, when it has something that is not there. False when that did not work. */
export async function keepSafe(s: RecoveryInfo): Promise<boolean> {
  if (hasMore(s) === 'no' || !s.project.rootIds.length) return true;
  try {
    const d = s.kept ? await designs.read(s.kept.id) : null;
    let link: KeptLink | null = null;
    if (d && same(parseProject(d.text), s.project)) link = { id: d.card.id, version: d.card.version };
    // Of a design that had no entry yet when it was written, the entry may be there by now.
    else if (!s.kept) for (const c of (await designs.list()).filter((x) => x.name === designName(s.project))) {
      const other = await designs.open(c.id).catch(() => null);
      if (other && same(other.project, s.project)) { link = other.link; break; }
    }
    // Over its entry only when that is the version this one goes on from.
    link ??= await keepBeside(s.project, s.kept && hasMore(s) === 'yes' && (!d || d.card.version === s.kept.version) ? s.kept : null);
    await storage.markSafe(s, link).catch(() => undefined);
    return true;
  } catch {
    return false; // it stays where it is
  }
}

/** The design that was on screen as it is in My designs, for when its last state could not be stored. */
async function shownBefore(row: Saved | null): Promise<Opened | null> {
  const t = row?.tabs[row.active];
  if (!t?.id || t.empty) return null;
  const wait = setTimeout(() => toast(`Opening “${t.name}” again…`, 'info'), 1000);
  try {
    await freshened(t.id);
    const d = await readDesign(t.id);
    // Deleted in another window meanwhile: nothing is missing.
    return d && d.project.rootIds.length ? { project: d.project, kept: d.link, step: 0, safe: true } : null;
  } catch (e) {
    toast(withDetails(`“${t.name}” did not open again. It is in My designs.`, e), 'error', 8000);
    return null;
  } finally {
    clearTimeout(wait);
  }
}

/** What was on screen in a window before. `own`: its snapshot, if there is one; `row`: its tabs. */
export async function onScreenBefore(own: RecoveryInfo | null, row: Saved | null): Promise<Opened | null> {
  // The snapshot can be from the tab before this one, when the page closed before the next was stored.
  if (!own || !turnedSince(row, own)) return own ? newest(own) : shownBefore(row);
  await keepSafe(own);
  return shownBefore(row);
}

/** What another device did with a design is known, or cannot be known soon. When the answer comes later, it is offered. */
async function freshened(id: string): Promise<void> {
  let late = false, wait: ReturnType<typeof setTimeout> | undefined;
  const asked = outside.refresh(id).then(() => (late ? offerNewer(id) : undefined)).catch(() => undefined);
  await Promise.race([asked, new Promise<void>((done) => { wait = setTimeout(() => { late = true; done(); }, modelingDefaults.otherDeviceWaitMs); })]);
  clearTimeout(wait);
}
async function offerNewer(id: string): Promise<void> {
  const link = openDesignId() === id ? keptState().link : null, card = link && (await designs.read(id))?.card;
  if (!link || !card || card.version === link.version || openDesignId() !== id) return;
  toast(`“${card.name}” is newer on your other device. What you see here is the earlier one.`, 'info', 60_000, { label: 'Open the newer one', run: () => void openNewer(id) });
}
async function openNewer(id: string): Promise<void> {
  if (openDesignId() !== id) return;
  // What was done here since becomes a design of its own.
  if (!(await keepDesign())) return;
  const epoch = docStore.loadEpoch, d = await designs.open(id).catch(() => null);
  if (d && docStore.loadEpoch === epoch) restoreSnapshot({ project: d.project, kept: d.link, step: 0, safe: true });
}
