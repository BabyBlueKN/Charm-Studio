/**
 * The right-click menu for objects (W-14 S6), shared by the 3D view and the object list so both
 * offer the same actions with the same shortcuts. Every action works on the objects the menu was
 * opened for: they are made the selection again first, and nothing happens if one of them is gone.
 */
import { commands, type NodeId } from '@charm-studio/document';
import { docStore, useApp } from '../state/app';
import { setSelection } from '../state/actions';
import * as A from '../state/actions';
import { pickUpSelection } from '../state/carry';
import { stampOf } from '../state/workspace';
import { useUiMode } from '../state/uiMode';
import { keyLabel } from '../state/keyBindings';
import { showMenu } from './ContextMenu';
import { editPicture } from './stampActions';

export function showObjectMenu(x: number, y: number, id: NodeId, opts: { rename?: () => void } = {}): void {
  const p = docStore.project;
  if (!p.nodes[id]) return;
  let ids = useApp.getState().selection;
  if (!ids.includes(id)) {
    setSelection([id]);
    ids = [id];
  }
  const nodes = ids.map((k) => p.nodes[k]!).filter(Boolean);
  const n = p.nodes[id]!;
  const locked = nodes.some((x) => x.locked);
  const hidden = nodes.every((x) => !x.visible);
  const stamp = ids.length === 1 ? stampOf(p, id) : null;
  const on = (act: () => void) => () => {
    const now = docStore.project;
    if (!ids.every((k) => now.nodes[k])) return;
    const sel = useApp.getState().selection;
    if (sel.length !== ids.length || !ids.every((k) => sel.includes(k))) setSelection(ids);
    act();
  };
  const simple = useUiMode.getState().mode === 'simple';
  showMenu(x, y, n.name, [
    stamp && { label: simple ? 'Edit the picture' : 'Edit artwork', testId: 'menu-edit-artwork', run: on(() => editPicture(stamp.id)) },
    stamp && 'separator',
    opts.rename && ids.length === 1 && { label: 'Rename', keys: keyLabel('rename'), testId: 'menu-rename', run: opts.rename },
    { label: simple ? 'Copy' : 'Duplicate', keys: keyLabel('duplicate'), disabled: locked, testId: 'menu-duplicate', run: on(() => A.duplicateSelection()) },
    ids.length === 1 && { label: 'Pick up and place', keys: keyLabel('pickUp'), disabled: locked, testId: 'menu-pick-up', run: on(() => void pickUpSelection()) },
    ids.length > 1 && !simple && { label: 'Group', keys: keyLabel('group'), disabled: locked, testId: 'menu-group', run: on(() => void A.groupSelection()) },
    nodes.some((x) => x.kind === 'group') && { label: simple ? 'Take apart' : 'Ungroup', keys: keyLabel('ungroup'), disabled: locked, testId: 'menu-ungroup', run: on(() => A.ungroupSelection()) },
    'separator',
    !simple && { label: 'Fit to view', keys: keyLabel('fit'), testId: 'menu-fit', run: on(() => A.fitSelection()) },
    { label: hidden ? 'Show' : 'Hide', keys: keyLabel('hide'), testId: 'menu-hide', run: on(() => commands.setVisible(docStore, ids, hidden)) },
    { label: locked ? 'Unlock' : 'Lock', testId: 'menu-lock', run: on(() => commands.setLocked(docStore, ids, !locked)) },
    'separator',
    { label: ids.length > 1 ? `Delete ${ids.length} ${simple ? 'parts' : 'objects'}` : 'Delete', keys: keyLabel('delete'), danger: true, disabled: locked, testId: 'menu-delete', run: on(() => A.deleteSelection()) },
  ]);
}
