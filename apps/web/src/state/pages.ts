/**
 * Pages (W-13): Cookie Cutter Studio, picture import and the text editor fill the workspace one at
 * a time. Every way of opening one goes through `openPage`, so two are never open together, and
 * the workspace behind an open page takes no keys (see `ui/shortcuts.ts`).
 */
import type { NodeId } from '@charm-studio/document';
import { useApp } from './app';

export type PageId = 'studio' | 'picture' | 'text';

/** Open one page and close the others. `textId` edits an existing text or text stamp. */
export function openPage(page: PageId, textId: NodeId | null = null): void {
  useApp.setState({ studioOpen: page === 'studio', importOpen: page === 'picture', textEditor: page === 'text' ? { id: textId } : null });
}

export function closePages(): void {
  const s = useApp.getState();
  if (s.studioOpen || s.importOpen || s.textEditor) useApp.setState({ studioOpen: false, importOpen: false, textEditor: null });
}

/** The page that is open, if any. */
export function openedPage(s: Pick<ReturnType<typeof useApp.getState>, 'studioOpen' | 'importOpen' | 'textEditor'> = useApp.getState()): PageId | null {
  return s.studioOpen ? 'studio' : s.importOpen ? 'picture' : s.textEditor ? 'text' : null;
}
