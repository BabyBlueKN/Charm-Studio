/**
 * Cookie cutters and 3D models in one tab (W-82, docs/design/ONE_3D_EDITOR.md), behind a switch in Settings. The places stay what they are and so does
 * everything that is stored; here is only which of them a design is shown in: a cookie in 'cookie', anything else in the 3D places.
 */
import type { Project } from '@charm-studio/document';
import { docStore, toast } from './app';
import { newProject } from './actions';
import { closePages, openImport } from './pages';
import { goToPlace, onlyIn, useTabs, type DocTab } from './tabs';
import { APP_TABS, EDITOR_NAME, inEditor, isBeside, isJoined, useUiMode, workspaceOf, type WorkspaceId } from './uiMode';
import { useWorkspace } from './workspace';

export type Kind = 'cookie' | 'editor';
export const useJoined = (): boolean => useWorkspace((s) => s.joined);

const COOKIE_PARTS = new Set(['stamp', 'cutter', 'handle', 'lockPart']);
/** What a design is, by what is in it. Null: nothing in it yet. */
export const kindOf = (p: Pick<Project, 'nodes' | 'rootIds'>): Kind | null => (!p.rootIds.length ? null : Object.values(p.nodes).some((n) => COOKIE_PARTS.has(n.kind)) ? 'cookie' : 'editor');

/** The design is a cookie, also while all tools or the cut are open on it. */
export const isCookieTab = (t: DocTab | undefined): boolean => !!t?.spaces.includes('cookie');
const activeTab = (): DocTab => { const { tabs, active } = useTabs.getState(); return tabs.find((t) => t.key === active)!; };

/** Print and the inventory stay open, and are then about the other design. */
function goTo(space: WorkspaceId): void {
  const { tab } = useUiMode.getState();
  goToPlace(space);
  if (isBeside(tab)) goToPlace(tab);
}
/** The place of the design on screen, when the open one is not one of its own. */
function follow(): void {
  if (!isJoined()) return;
  const { spaces } = activeTab(), now = workspaceOf(useUiMode.getState().tab);
  if (spaces.some((s) => s === now || (inEditor(s) && inEditor(now)))) return;
  goTo(spaces.includes('cookie') ? 'cookie' : spaces.includes('editor') ? 'editor' : 'splitter');
}
/** A design that is opened says itself what it is, wherever it was opened from. */
function sort(): void {
  if (!isJoined()) return;
  const kind = kindOf(docStore.project);
  if (kind && !activeTab().spaces.some((s) => (kind === 'cookie' ? s === 'cookie' : inEditor(s)))) onlyIn(kind);
  follow();
}
docStore.subscribe((_, change) => { if (change === 'load') sort(); });
useTabs.subscribe((s, before) => { if (s.active !== before.active) follow(); });
useWorkspace.subscribe((s, before) => { if (s.joined && !before.joined) sort(); });

/** The start page: which of the two the new design will be. */
export function startAs(kind: Kind): void {
  closePages();
  onlyIn(kind);
  goToPlace(kind);
}

/** A picture that was brought to a 3D design or beside a cookie: it can become a cookie of its own, but only when that is wanted. */
export function askForCookie(file: File): void {
  toast(`“${file.name}” is a picture. It can become a cookie cutter.`, 'info', 12000, { label: 'Make a cookie from it', run: () => { newProject(); startAs('cookie'); openImport({ file }); } });
}

/** What a place is called in a text, and how one goes back to it. With one tab there is none called Cookie Cutter to name. */
export function placeWords(space: WorkspaceId, joined: boolean): { name: string; go: string; back: string; change: string; make: string } {
  if (joined && space === 'cookie') return { name: 'the cookie', go: 'Make a cookie', back: 'Back to the cookie', change: 'Change the cookie', make: 'Make a cookie first, then come back here.' };
  // Print is a step of the same tab for these, so there is no other place to name.
  if (space !== 'cookie') return { name: 'the model', go: 'Open a 3D file', back: 'Back to the model', change: 'Change the model', make: 'Open a 3D model, or make a shape in Edit.' };
  const name = APP_TABS.find((t) => t.id === space)!.label;
  return { name, go: `Go to ${name}`, back: `Back to ${name}`, change: `Change it in ${name}`, make: `Make something in ${name} first, then come back here.` };
}
/** The way from a cookie to every tool, for its button and for the line above that. */
export const allToolsWords = (joined: boolean): { where: string; open: string } => (joined ? { where: 'With all tools open.', open: 'Show all tools' } : { where: `In the tab ${EDITOR_NAME}.`, open: `Open ${EDITOR_NAME}` });
