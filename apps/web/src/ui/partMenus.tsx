/**
 * Menu entries that more than one menu offers (W-40): lining up, spacing, mirroring, colours and the
 * view. The tool panel, the rail and the right-click menus take them from here, so a tool has one name,
 * one picture and one order everywhere.
 */
import { goToTab } from './AppTabs';
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceAround, AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceAround, ArrowDown, ArrowDownLeft,
  ArrowLeft, ArrowRight, ArrowUp, Camera, Cookie, Focus, FolderOpen, Image, PenTool, Pin, Shapes, Stamp as StampIcon, Type, UnfoldVertical,
  PencilRuler,
} from 'lucide-react';
import { commands, PALETTE, type AlignMode, type Axis, type NodeId } from '@charm-studio/document';
import * as A from '../state/actions';
import { docStore, useApp } from '../state/app';
import { keyLabel } from '../state/keyBindings';

import { recentColours } from './colour';
import type { MenuEntries, MenuEntry, MenuItem } from './ContextMenu';
import { MirrorIcon, PrimitiveIcon } from './icons';
import { openAddPanel } from './Library';
import { GO_ON, isWaiting } from '../state/drawings';
import { openPage } from '../state/pages';
import { BASICS, STARTS } from './Welcome';

type Icon = MenuItem['icon'];
const MODES: AlignMode[] = ['min', 'center', 'max'];
const SIDES: { axis: Axis; name: string; words: [string, string, string]; icons: [Icon, Icon, Icon]; space: Icon }[] = [
  { axis: 0, name: 'Left and right', words: ['Left', 'Middle', 'Right'], icons: [AlignStartVertical, AlignCenterVertical, AlignEndVertical], space: AlignHorizontalSpaceAround },
  // Seen from above, the front of the plate is the near edge.
  { axis: 1, name: 'Front and back', words: ['Front', 'Middle', 'Back'], icons: [AlignEndHorizontal, AlignCenterHorizontal, AlignStartHorizontal], space: AlignVerticalSpaceAround },
  { axis: 2, name: 'Up and down', words: ['Bottom', 'Middle', 'Top'], icons: [AlignEndHorizontal, AlignCenterHorizontal, AlignStartHorizontal], space: UnfoldVertical },
];

/** What a menu puts around every choice (close a folded group, check the parts are still there). */
type Guard = (act: () => void) => () => void;
const plain: Guard = (act) => act;

const lineUpRows = (act: (axis: Axis, mode: AlignMode) => Promise<void>, on: Guard): MenuEntry[] =>
  SIDES.flatMap((s): MenuEntry[] => [
    { heading: s.name },
    { label: s.name, row: MODES.map((m, i) => ({ label: s.words[i]!, icon: s.icons[i], run: on(() => void act(s.axis, m)) })) },
  ]);

/** Line up the selected parts with each other, or with the one picked last. */
export const lineUpEntries = (on: Guard = plain): MenuEntries => [
  ...lineUpRows(A.alignSelection, on),
  'separator',
  { label: 'Keep the last one in place', hint: 'The others move to the part you picked last', icon: Pin, testId: 'line-up-last', items: lineUpRows(A.alignToKey, on) },
];

export const spaceEntries = (on: Guard = plain): MenuEntries => SIDES.map((s) => ({ label: s.name, icon: s.space, run: on(() => void A.distributeSelection(s.axis)) }));

const MIRROR: Record<Axis, Icon> = { 0: () => <MirrorIcon axis="X" />, 1: () => <MirrorIcon axis="Y" />, 2: () => <MirrorIcon axis="Z" /> };
export const mirrorEntries = (on: Guard = plain): MenuEntries => SIDES.map((s) => ({ label: s.name, icon: MIRROR[s.axis], run: on(() => void A.mirrorSelection(s.axis)) }));

/** The ready-made colours and the ones used lately. Any other colour is in the panel. */
export function colourEntries(ids: readonly NodeId[], on: Guard = plain): MenuEntries {
  const used = new Set(ids.map((id) => docStore.project.nodes[id]?.color.toLowerCase()));
  const row = (colours: readonly string[], label: string): MenuEntry => ({
    label,
    row: colours.map((c) => ({ label: c.toUpperCase(), colour: c, checked: used.size === 1 && used.has(c.toLowerCase()), run: on(() => commands.setColor(docStore, ids, c)) })),
  });
  const recent = recentColours();
  return [row(PALETTE, 'Colours'), recent.length > 0 && { heading: 'Used lately' }, recent.length > 0 && row(recent, 'Used lately')];
}

/** The sides the 3D view can be seen from. */
export const sideEntries = (): MenuEntries => [
  { label: 'A corner', hint: 'The usual view', icon: ArrowDownLeft, keys: keyLabel('viewIso'), testId: 'look-corner', run: () => A.viewFrom([1, -1.4, 1]) },
  { label: 'The top', icon: ArrowDown, keys: keyLabel('viewTop'), testId: 'look-top', run: () => A.viewFrom([0, 0, 1]) },
  { label: 'The front', icon: ArrowUp, keys: keyLabel('viewFront'), testId: 'look-front', run: () => A.viewFrom([0, -1, 0]) },
  { label: 'The left', icon: ArrowRight, testId: 'look-left', run: () => A.viewFrom([-1, 0, 0]) },
  { label: 'The right', icon: ArrowLeft, keys: keyLabel('viewRight'), testId: 'look-right', run: () => A.viewFrom([1, 0, 0]) },
];
export const lookEntries = (): MenuEntries => [
  { label: 'Zoom to the selected part', icon: Focus, keys: keyLabel('fit'), why: !useApp.getState().selection.length && 'Click a part first', testId: 'look-fit', run: A.fitSelection },
  'separator',
  { heading: 'Look from' },
  ...sideEntries(),
];

const START_ICONS = { shape: Shapes, draw: PencilRuler, picture: Image, photo: Camera, name: Type } as const;
/** The Create menu of the Cookie Cutter: the starts of its welcome screen, then what goes into the open project. */
export const createEntries = (): MenuEntries => [
  { heading: 'Make a cookie cutter' },
  ...STARTS.map((s) => ({ label: s.id === 'draw' && isWaiting('cookie') ? GO_ON : s.title, hint: s.text, icon: START_ICONS[s.id], testId: s.id === 'shape' ? 'open-studio' : s.id === 'name' ? 'add-text' : `create-${s.id}`, run: s.run })),
  'separator',
  { label: 'Handles', hint: 'Many at once, to glue to your stamps', icon: StampIcon, testId: 'create-handles', run: () => goToTab('handles') },
  { label: 'Add to this project', hint: 'Another shape, or artwork for a stamp', icon: Shapes, testId: 'new-shape', run: openAddPanel },
];

/** The Create menu of the 3D Editor: 3D first, and one way to a cookie cutter at the end. */
export const solidEntries = (openFile: () => void): MenuEntries => [
  { label: 'Open a 3D file', hint: 'STL, OBJ, GLB, 3MF or STEP', icon: FolderOpen, testId: 'create-open', run: openFile },
  'separator',
  ...BASICS.map((s) => ({ label: s.word, icon: () => <PrimitiveIcon kind={s.kind} size={18} />, testId: `create-${s.kind}`, run: () => void A.addPrimitive(s.kind) })),
  { label: 'More shapes', hint: 'Also artwork for a stamp', icon: Shapes, testId: 'new-shape', run: openAddPanel },
  { label: 'Text', icon: Type, testId: 'add-text', run: () => openPage('text') },
  { label: 'Sketch', hint: 'Draw a flat shape, then make it 3D', icon: PenTool, testId: 'create-sketch', run: () => goToTab('sketch') },
  'separator',
  { label: 'Cookie cutter', hint: 'From a shape, a picture or a name', icon: Cookie, testId: 'open-studio', run: () => openPage('studio') },
];
