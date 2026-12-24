/** Keep pieces of a picture together, take them apart where their lines cross, or make one piece of them. */
import { useMemo } from 'react';
import { Group, SquaresUnite, Ungroup } from 'lucide-react';
import { cutPieceOfSet, isEffectivelyLocked, type CookieDesign, type StampNode } from '@charm-studio/document';
import { docStore, useApp } from '../state/app';
import { livePieces, useWorkspace } from '../state/workspace';
import { groupChosen, mergePieces } from '../state/artwork';
import { groupChoices } from '../state/design';
import { onlyKeepsTogether } from '../state/lineGroups';
import { keyLabel } from '../state/keyBindings';
import { canUngroup, canUngroupPicture, ungroup, useCanUngroup, useCanUngroupPicture } from '../state/ungroup';
import type { MenuEntry } from './ContextMenu';
import { HelpMark } from './HelpMark';

const APART = 'Take it apart where its lines cross or meet, so each line can be chosen by itself';

/** Merge alone, for the Cookie Cutter: Group and Ungroup are on its toolbar. */
export function MergeButton({ stampId, design, ids, disabled }: { stampId: string; design: CookieDesign; ids: readonly string[]; disabled: boolean }) {
  if (!groupChoices(design, ids).merge) return null;
  return <div className="group-row"><button type="button" className="btn" disabled={disabled} title="Make one piece of them. It gets the depth of the first one." data-testid="piece-merge" onClick={() => mergePieces(stampId, ids)}><SquaresUnite aria-hidden /> Merge</button></div>;
}

/** Group and Ungroup on the toolbar of the Cookie Cutter (owner, 2026-12-24): for the chosen pieces, or for the whole picture of the chosen stamp. `why` says what is missing while a button is off. */
export function useLineTools(): Record<'group' | 'ungroup', { run?: () => void; why: string }> {
  const stamp = useApp((s) => (s.selection.length === 1 && s.project.nodes[s.selection[0]!]?.kind === 'stamp' ? (s.project.nodes[s.selection[0]!] as StampNode) : null));
  const sel = useWorkspace((s) => s.pieceSel), ids = livePieces(stamp, sel), d = stamp?.artwork.design ?? null;
  const usable = useApp((s) => !!stamp && !isEffectivelyLocked(s.project, stamp.id) && !cutPieceOfSet(s.project, stamp.id));
  const ofPieces = useCanUngroup(d, ids), ofPicture = useCanUngroupPicture(ids.length ? null : stamp);
  const key = ids.join(), only = useMemo(() => !!d && !!key && groupChoices(d, key.split(',')).group && onlyKeepsTogether(d, key.split(',')), [d, key]);
  if (!stamp) return { group: { why: 'Group: choose pieces of a picture first' }, ungroup: { why: 'Ungroup: choose a stamp or pieces of its picture first' } };
  if (!usable) return { group: { why: 'This stamp cannot be changed now' }, ungroup: { why: 'This stamp cannot be changed now' } };
  const free = !ids.some((id) => d?.entities.find((e) => e.id === id)?.locked);
  return {
    group: free && d && ids.length && groupChoices(d, ids).group
      ? { run: () => void groupChosen(stamp.id, ids), why: only ? 'Group: keeps them together. The first outline only comes back from all its pieces, unchanged since Ungroup' : 'Group: choose and move them together' }
      : { why: free ? 'Group: choose two or more pieces first' : 'One of these pieces is locked' },
    ungroup: free && (ids.length ? ofPieces : ofPicture) !== 'no'
      ? { run: () => void ungroup(stamp.id, ids.length ? ids : undefined), why: `Ungroup: ${APART[0]!.toLowerCase()}${APART.slice(1)}` }
      : { why: free ? 'Nothing to ungroup: no lines cross or meet here' : 'One of these pieces is locked' },
  };
}

export function GroupButtons({ stampId, design, ids, disabled, merge = false }: { stampId: string; design: CookieDesign; ids: readonly string[]; disabled: boolean; merge?: boolean }) {
  const can = groupChoices(design, ids), apart = useCanUngroup(design, ids);
  const key = ids.join(), only = useMemo(() => onlyKeepsTogether(design, key.split(',')), [design, key]);
  return (
    <>
      {can.group && <button type="button" className="btn" disabled={disabled} title="Choose and move them together" data-testid="piece-group" onClick={() => groupChosen(stampId, ids)}><Group aria-hidden /> Group</button>}
      {can.group && only && <HelpMark name="What does Group do with these pieces?" testId="piece-group-help">It keeps them together; the first outline only comes back from all its pieces, unchanged since Ungroup.</HelpMark>}
      {apart !== 'no' ? <button type="button" className="btn" disabled={disabled} title={APART} data-testid="piece-ungroup" onClick={() => void ungroup(stampId, ids)}><Ungroup aria-hidden /> Ungroup</button>
        : ids.length === 1 && !disabled && <span className="hint" data-testid="piece-no-ungroup" title="No lines cross or meet in this piece">Nothing to ungroup</span>}
      {merge && can.merge && <button type="button" className="btn" disabled={disabled} title="Make one piece of them. It gets the depth of the first one." data-testid="piece-merge" onClick={() => mergePieces(stampId, ids)}><SquaresUnite aria-hidden /> Merge</button>}
    </>
  );
}

/** Ungroup for the whole picture, where no piece of it is chosen. */
export function UngroupPicture({ stamp, disabled }: { stamp: StampNode; disabled: boolean }) {
  const apart = useCanUngroupPicture(stamp);
  if (apart === 'no') return null;
  return <><button type="button" className="btn" disabled={disabled} data-testid="picture-ungroup" onClick={() => void ungroup(stamp.id)}><Ungroup aria-hidden /> Ungroup</button><HelpMark what="Ungroup">{APART}.</HelpMark></>;
}

/** Group and Ungroup in the right-click menu of the 3D view and the list: for these pieces, or the whole picture. */
export function lineEntries(stamp: StampNode, ids?: readonly string[]): (MenuEntry | false)[] {
  const d = stamp.artwork.design, disabled = stamp.locked;
  if (cutPieceOfSet(docStore.project, stamp.id)) return [];
  const apart = d && ids ? canUngroup(d, ids) : canUngroupPicture(stamp);
  return [
    !!d && !!ids && groupChoices(d, ids).group && { label: 'Group', icon: Group, keys: keyLabel('group'), disabled, testId: 'menu-piece-group', run: () => void groupChosen(stamp.id, ids) },
    apart !== 'no' && { label: ids ? 'Ungroup' : 'Ungroup the picture', icon: Ungroup, keys: keyLabel('ungroup'), disabled, testId: 'menu-piece-ungroup', run: () => void ungroup(stamp.id, ids) },
  ];
}
