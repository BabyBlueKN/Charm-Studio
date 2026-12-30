/**
 * Which state of a design is opened as the app starts: its last snapshot, or the one in My designs. The one that has everything the other
 * has, by the steps of the window (`steps.ts` in packages/persistence), never by the clock. When neither is sure to, both are kept, and a line
 * says so; only which of the two is on screen then goes by time. Nothing is ever written over a state that was not looked at.
 */
import { modelingDefaults } from '@charm-studio/defaults';
import { FILE_EXTENSION, parseProject, type Project } from '@charm-studio/document';
import { downloadBytes, safeFileName } from '@charm-studio/io';
import { hasMore, recordKey, type KeptLink, type RecoveryInfo, type RefusedCopy } from '@charm-studio/persistence';
import { restoreSnapshot } from './actions';
import { docStore, storage, toast, useApp } from './app';
import { aboutDesign, designName, designs, entryWith, inTurn, keepDesign, keptState, openDesignId, outside, same, tellOlder } from './designs';
import { showTab, tabOfDesign, turnedSince, type Saved } from './tabs';
import { withDetails } from './wording';

/** `safe`: My designs has it just so. `gone`: it had, and it was deleted there since. It can still be shown, but does not go back by itself. */
export interface Opened { project: Project; kept?: KeptLink; step?: number; safe: boolean; gone?: boolean }

/** Over the entry of `link`, or else in the one that has just this already, or in a new one. Looked up in turn: the design on screen can be kept at the same moment. */
const keepBeside = (p: Project, link: KeptLink | null): Promise<KeptLink> => inTurn(async () => (!link && await entryWith(p)) || (await designs.keep(p, { name: designName(p), about: aboutDesign(p), picture: null }, link)).link);
/** With the entry it belongs to now, when that moved apart just before the page ended. */
const followed = async (s: RecoveryInfo): Promise<RecoveryInfo> => (s.kept ? { ...s, kept: await designs.follow(s.kept).catch(() => s.kept!) } : s);
/** Its next writing becomes an entry of its own, whatever is in My designs. */
const apart = (link: KeptLink): KeptLink => ({ ...link, version: '' });

/** `s`: a snapshot, with the entry of My designs it belongs to. */
export async function newest(found: RecoveryInfo): Promise<Opened> {
  const s = await followed(found), mine: Opened = { project: s.project, safe: false, ...(s.kept && { kept: s.kept }), ...(s.step !== undefined && { step: s.step }) };
  if (!s.kept) {
    // The page can have ended right after its first keeping.
    const link = await entryWith(s.project).catch(() => null);
    return link ? { ...mine, kept: link, step: 0, safe: true } : mine;
  }
  // A copied tab that did not change: what became of the original since is that of the original.
  if (s.kept.copy && hasMore(s) === 'no') return { ...mine, safe: true };
  if (!s.kept.copy) await freshened(s.kept.id);
  try {
    const d = await designs.read(s.kept.id);
    if (!d) return hasMore(s) === 'no' ? { ...mine, safe: true, gone: true } : mine;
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
export async function keepSafe(found: RecoveryInfo): Promise<boolean> {
  const s = await followed(found);
  if (hasMore(s) === 'no' || !s.project.rootIds.length) return true;
  try {
    const d = s.kept ? await designs.read(s.kept.id) : null;
    let link: KeptLink | null = null;
    if (d && same(parseProject(d.text), s.project)) link = { id: d.card.id, version: d.card.version };
    // Over its entry only when that is the version this one goes on from.
    const goesOn = s.kept && hasMore(s) === 'yes' && (!d || d.card.version === s.kept.version) ? s.kept : null;
    link ??= await keepBeside(s.project, goesOn);
    await storage.markSafe(s, link).catch(() => undefined);
    return true;
  } catch {
    return false; // it stays where it is
  }
}

/** What windows that were closed before left goes into My designs. One that there is no room for is offered instead, one after another. */
export async function keepLeftovers(): Promise<void> {
  for (const s of await storage.leftovers().catch(() => [])) {
    const { recovery } = useApp.getState();
    if (recovery && recordKey(recovery) === recordKey(s)) continue;
    if (!(await keepSafe(s)) && !useApp.getState().recovery) useApp.setState({ recovery: s });
  }
  tellRefused();
}

/** Copies that were told since the app started. */
const toldNow = new Set<string>();
/** A copy that does not open is not passed over: it is said, with why, and can be had as the file it is. */
function tellRefused(): void {
  for (const s of storage.refused()) {
    if (toldNow.has(recordKey(s))) continue;
    toldNow.add(recordKey(s));
    toast(withDetails(`A copy of “${s.name}” that was not saved before could not be opened. It is still in this browser.`, new Error(s.why)), 'warning', 60_000, { label: 'Save it as a file', run: () => void saveRefused(s) });
  }
}
async function saveRefused(s: RefusedCopy): Promise<void> {
  try {
    const text = await storage.textOf(s);
    if (text === null) throw new Error('It is not there any more.');
    downloadBytes(new TextEncoder().encode(text), safeFileName(s.name, FILE_EXTENSION), 'application/json');
    await storage.toldOf(s);
  } catch (e) {
    toast(withDetails('The copy was not saved as a file.', e), 'error', 8000);
  }
}

/** The design that was on screen as it is in My designs, for when its last state could not be stored. */
async function shownBefore(row: Saved | null): Promise<Opened | null> {
  const t = row?.tabs[row.active];
  if (!t?.id || t.empty) return null;
  const wait = setTimeout(() => toast(`Opening “${t.name}” again…`, 'info'), 1000);
  try {
    const fresh = await freshened(t.id);
    // Only what is here: the folder was asked, and its time is over.
    const d = await designs.open(t.id);
    if (!d && !fresh) toast(`“${t.name}” did not open again. Look for it in My designs.`, 'warning', 8000);
    // Else deleted in another window meanwhile: nothing is missing.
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

/** What another device did with a design is known, or cannot be known soon (then false). When the answer comes later, it is offered. */
async function freshened(id: string): Promise<boolean> {
  let late = false, known = false, wait: ReturnType<typeof setTimeout> | undefined;
  const asked = outside.refresh(id).then((older) => { known = true; if (older) return tellOlder(id, older); return late ? offerNewer(id) : undefined; }).catch(() => undefined);
  await Promise.race([asked, new Promise<void>((done) => { wait = setTimeout(() => { late = true; done(); }, modelingDefaults.otherDeviceWaitMs); })]);
  clearTimeout(wait);
  return known;
}
async function offerNewer(id: string): Promise<void> {
  const link = openDesignId() === id ? keptState().link : null, card = link && (await designs.read(id))?.card;
  if (!link || !card || card.version === link.version || openDesignId() !== id) return;
  toast(`“${card.name}” is newer on your other device. What you see here is the earlier one.`, 'info', 60_000, { label: 'Open the newer one', run: () => void openNewer(id) });
}
/** Asked for again by hand: the newer one of the folder takes the place of the earlier one, also on screen. */
export async function tryNewer(id: string): Promise<void> {
  try {
    const older = await outside.bring(id);
    if (older) return tellOlder(id, older);
    const key = tabOfDesign(id);
    if (key !== null) await showTab(key);
    const card = (await designs.read(id))?.card, link = openDesignId() === id ? keptState().link : null;
    if (card && card.version !== card.copied) {
      // Changed here since: then nothing was asked for. The next round puts both in My designs.
      outside.kept();
      return toast(`“${card.name}” was changed here, so it stays as it is. The newer one comes beside it in My designs once your computer can be reached.`, 'info', 9000);
    }
    // Only another version is loaded: the same one again would take the steps for Undo away.
    if (card && link && card.version !== link.version) return await openNewer(id);
    toast(card ? `“${card.name}” is the newest one now, in My designs.` : 'This design was deleted from My designs.', 'info', 7000);
  } catch (e) {
    toast(withDetails('This design did not open.', e), 'error', 8000);
  }
}
async function openNewer(id: string): Promise<void> {
  if (openDesignId() !== id) return;
  // What was done here since becomes a design of its own.
  if (!(await keepDesign())) return;
  const epoch = docStore.loadEpoch, d = await designs.open(id).catch(() => null);
  if (d && docStore.loadEpoch === epoch) restoreSnapshot({ project: d.project, kept: d.link, step: 0, safe: true });
}
