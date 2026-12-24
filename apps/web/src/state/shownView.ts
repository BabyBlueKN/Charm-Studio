/**
 * The view that is really on screen. The chosen one is kept as it is (`workspace.ts`); a cut is always made in 3D, and the
 * 3D Editor has a 2D view only for a stamp: without one it shows 3D, whatever was chosen for an earlier design.
 */
import type { Project } from '@charm-studio/document';
import { docStore, useApp } from './app';
import { useUiMode, workspaceOf, type AppTab } from './uiMode';
import { useWorkspace, type WorkspaceView } from './workspace';

export const hasStamp = (p: Project): boolean => Object.values(p.nodes).some((n) => n.kind === 'stamp');

/** Whether there is a choice between 3D, 2D and both. */
export const hasViews = (tab: AppTab, stamp: boolean): boolean => tab !== 'splitter' && (stamp || workspaceOf(tab) !== 'editor');

export const useHasStamp = (): boolean => useApp((s) => hasStamp(s.project));

export function useShownView(): WorkspaceView {
  const view = useWorkspace((s) => s.view), tab = useUiMode((s) => s.tab), stamp = useHasStamp();
  return hasViews(tab, stamp) ? view : '3d';
}

export function shownView(): WorkspaceView {
  return hasViews(useUiMode.getState().tab, hasStamp(docStore.project)) ? useWorkspace.getState().view : '3d';
}
