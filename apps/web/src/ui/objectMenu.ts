/**
 * The right-click menu for objects (W-14 S6), shared by the 3D view and the object list so both
 * offer the same actions with the same shortcuts. Every action works on the objects the menu was
 * opened for: they are made the selection again first, and nothing happens if one of them is gone.
 */
import { AlignCenter, AlignHorizontalSpaceAround, BookmarkPlus, Copy, CopyPlus, Eye, EyeOff, FlipHorizontal2, Focus, Group, Hand, Lock, LockOpen, Palette, PencilRuler, PenLine, Ruler, TextCursorInput, Trash, Ungroup } from 'lucide-react';
import { commands, isPiece, savedCookieProblem, type NodeId } from '@charm-studio/document';
import { docStore, useApp } from '../state/app';
import { setSelection } from '../state/actions';
import * as A from '../state/actions';
import { pickUpSelection } from '../state/carry';
import { stampOf } from '../state/workspace';
import { useUiMode } from '../state/uiMode';
import { keyLabel } from '../state/keyBindings';
import { openPage } from '../state/pages';
import { showMenu } from './ContextMenu';
import { colourEntries, lineUpEntries, mirrorEntries, spaceEntries } from './partMenus';
import { lineEntries } from './GroupButtons';
import { openSaveShape } from './MyShapes';
import { changeCookieDrawing } from '../sketch/cookieDrawing';
import { editPicture } from './stampActions';

export function showObjectMenu(x: number, y: number, id: NodeId, opts: { rename?: () => void; pieces?: readonly string[] } = {}): void {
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
  const many = ids.length > 1;
  showMenu(x, y, n.name, [
    { heading: many ? `${ids.length} parts` : n.name },
    stamp && { label: 'Edit the picture', icon: PenLine, testId: 'menu-edit-artwork', run: on(() => editPicture(stamp.id)) },
    !!stamp?.artwork.drawing && { label: 'Change the drawing', hint: 'Its lines, sizes and rules', icon: PencilRuler, disabled: stamp.locked, testId: 'menu-cookie-drawing', run: on(() => changeCookieDrawing(stamp.id)) },
    ...(stamp?.id === id ? lineEntries(stamp, opts.pieces) : []),
    stamp && { label: 'More sizes…', hint: 'Small, medium or large of this cookie', icon: Ruler, testId: 'menu-sizes', run: on(() => openPage('sizes', stamp.id)) },
    stamp && { label: 'Save as my shape…', hint: 'Keep this cookie, to add it to any design', icon: BookmarkPlus, why: savedCookieProblem(p, stamp.id) ?? false, testId: 'menu-save-shape', run: on(() => openSaveShape(stamp.id)) },
    stamp && 'separator',
    opts.rename && !many && { label: 'Rename', icon: TextCursorInput, keys: keyLabel('rename'), testId: 'menu-rename', run: opts.rename },
    { label: 'Copy', icon: Copy, keys: keyLabel('duplicate'), disabled: locked, testId: 'menu-duplicate', run: on(() => A.duplicateSelection()) },
    A.copyStep() && { label: 'Copy again', hint: 'Another copy, moved as far as the last one', icon: CopyPlus, disabled: locked, testId: 'menu-copy-again', run: on(() => A.repeatCopy()) },
    !many && { label: 'Pick up and place', icon: Hand, keys: keyLabel('pickUp'), disabled: locked, testId: 'menu-pick-up', run: on(() => void pickUpSelection()) },
    { label: 'Colour', icon: Palette, disabled: locked, testId: 'menu-colour', items: colourEntries(ids, on) },
    many && { label: 'Line up', icon: AlignCenter, disabled: locked, testId: 'menu-line-up', items: lineUpEntries(on) },
    ids.length > 2 && { label: 'Space evenly', icon: AlignHorizontalSpaceAround, disabled: locked, testId: 'menu-space', items: spaceEntries(on) },
    !simple && { label: 'Mirror', icon: FlipHorizontal2, disabled: locked, testId: 'menu-mirror', items: mirrorEntries(on) },
    many && !simple && { label: 'Join', icon: Group, keys: keyLabel('group'), disabled: locked, testId: 'menu-group', run: on(() => void A.groupSelection()) },
    nodes.some((x) => x.kind === 'group') && { label: nodes.every((x) => x.kind !== 'group' || isPiece(x)) ? 'Put it back together' : 'Split up', icon: Ungroup, keys: keyLabel('ungroup'), disabled: locked, testId: 'menu-ungroup', run: on(() => A.ungroupSelection()) },
    'separator',
    !simple && { label: many ? 'Zoom to these parts' : 'Zoom to this part', icon: Focus, keys: keyLabel('fit'), testId: 'menu-fit', run: on(() => A.fitSelection()) },
    { label: hidden ? 'Show' : 'Hide', icon: hidden ? Eye : EyeOff, keys: keyLabel('hide'), testId: 'menu-hide', run: on(() => commands.setVisible(docStore, ids, hidden)) },
    { label: locked ? 'Unlock' : 'Lock', icon: locked ? LockOpen : Lock, testId: 'menu-lock', run: on(() => commands.setLocked(docStore, ids, !locked)) },
    'separator',
    { label: many ? `Delete ${ids.length} parts` : 'Delete', icon: Trash, keys: keyLabel('delete'), danger: true, why: locked && 'Locked. Unlock it first', testId: 'menu-delete', run: on(() => A.deleteSelection()) },
  ]);
}
