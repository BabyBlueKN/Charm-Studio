/**
 * Cookie cutters and 3D models in one tab (W-82, docs/design/ONE_3D_EDITOR.md), behind a switch in Settings. The places stay what they are and so does
 * everything that is stored; here is only which of them a design is shown in: a cookie in 'cookie', anything else in the 3D places.
 */
import type { Project } from '@charm-studio/document';
import { docStore } from './app';
import { closePages } from './pages';
import { goToPlace, onlyIn, useTabs, type DocTab } from './tabs';
import { inEditor, isBeside, isJoined, useUiMode, workspaceOf, type WorkspaceId } from './uiMode';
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
