/**
 * Adding and removing the parts of an existing set (owner 2026-12-15), shared by the switches of
 * both modes. Each change is one undo step; the hole in the stamp and the handle are separate.
 */
import { handleSizes, isTwistLock } from '@charm-studio/defaults';
import { commands, setPartsOf, stampHandleSize, type Project, type StampNode } from '@charm-studio/document';
import { docStore, useApp } from '../state/app';
import * as A from '../state/actions';

export interface PartsValue { cutter: boolean; hole: boolean; handle: boolean; lock: boolean; sizeMm: number; /** The lock between the stamp and its cutter. */ duoLock: boolean; /** The cutter keeps the lock's holes when the stamp has no lock. */ keepLockHoles: boolean }

export function partsValue(project: Project, stamp: StampNode): PartsValue {
  const parts = setPartsOf(project, stamp.id);
  return {
    cutter: parts.cutterIds.length > 0,
    hole: stamp.settings.recess.enabled,
    handle: parts.handleIds.length > 0,
    lock: isTwistLock(stamp.settings.standard),
    sizeMm: stampHandleSize(stamp.settings) ?? handleSizes.standard,
    duoLock: !!stamp.settings.duoLock,
    keepLockHoles: parts.cutterIds.some((id) => { const c = project.nodes[id]; return c?.kind === 'cutter' && !!c.settings.keepLockHoles; }),
  };
}

/** Returns what went wrong, if anything; the document is then unchanged. */
export function changeSetParts(stamp: StampNode, want: Partial<PartsValue>): string | undefined {
  try {
    commands.setSetParts(docStore, stamp.id, want);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  // A removed part leaves the selection.
  const now = useApp.getState().selection;
  const sel = now.filter((id) => docStore.project.nodes[id]);
  if (sel.length !== now.length) A.setSelection(sel.length ? sel : [stamp.id]);
  return undefined;
}
