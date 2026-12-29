import type { Project } from '@charm-studio/document';
import type { WorkspaceView } from '../state/workspace';
import type { WorkspaceId } from '../state/uiMode';
import { designContext } from './designCommands';
import { context } from './tools';
import { EDITOR_NAME, isJoined } from '../state/uiMode';

interface SplitSnapshot {
  model: string;
  selected: string | null;
  parts: { key: string; name: string; sizeMm: number[]; hidden: boolean }[];
  canCut: boolean; cuts: number; pegs: boolean; turned: boolean; choice?: string;
}

export function chatContext(workspace: WorkspaceId, view: WorkspaceView, step: string | undefined,
  project: Project, ids: string[], pieceIds: string[], bounds: (id: string) => unknown,
  region?: number, split?: SplitSnapshot) {
  if (split) return { workspace: `${EDITOR_NAME}, splitting`, view: '3D', split };
  const parts = ids.flatMap(id => {
    const n = project.nodes[id];
    if (!n) return [];
    const dimensions = n.kind === 'stamp' || n.kind === 'cutter' ? context(project, id, region) : undefined;
    const design = n.kind === 'stamp' && region === undefined ? (() => { try { return designContext(project, id, pieceIds); } catch { return undefined; } })() : undefined;
    return [{ name: n.name, kind: n.kind, boundsMm: bounds(id), dimensions,
      designSizeMm: design?.designSize, pieces: design?.pieces.map(p => ({
        ref: p.ref, name: p.name, kind: p.kind, sizeMm: p.size, centerMm: p.center, raisedMm: p.raisedMm,
        selected: p.selected, locked: p.locked, holes: p.holes,
      })) }];
  });
  return { workspace: { cookie: isJoined() ? `${EDITOR_NAME}, cookie cutter` : 'Cookie Cutter', editor: EDITOR_NAME, splitter: `${EDITOR_NAME}, splitting` }[workspace],
    view: workspace === 'splitter' ? '3D' : view === 'split' ? 'split' : view.toUpperCase(),
    step: workspace === 'cookie' ? step ?? 'start' : undefined, parts };
}
