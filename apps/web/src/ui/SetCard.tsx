/**
 * The top of the properties panel for a cookie set's parts (W-14): what the part is, its finished
 * size, and the two or three things people do next with it. Settings come below.
 */
import { aabb } from '@charm-studio/core';
import { commands, setPartsOf, type CutterNode, type HandleNode, type StampNode } from '@charm-studio/document';
import { isTwistLock } from '@charm-studio/defaults';
import type { NodeResult } from '@charm-studio/kernel';
import { Image, PenLine, Type } from 'lucide-react';
import { docStore, toast, useApp } from '../state/app';
import { SetParts, type SetPartsValue } from './SetParts';
import * as A from '../state/actions';
import { showStamp } from '../state/artwork';
import { openPage } from '../state/pages';
import { setPrefs, useWorkspace } from '../state/workspace';
import { fmt } from './expr';

type Part = StampNode | CutterNode | HandleNode;

/** The stamp a part belongs to (the stamp itself, the one a cutter fits around, or a handle's). */
function stampFor(n: Part, nodes: Record<string, { kind: string } | undefined>): StampNode | null {
  if (n.kind === 'stamp') return n;
  if (n.stampId) {
    const st = nodes[n.stampId];
    return st?.kind === 'stamp' ? (st as StampNode) : null;
  }
  return null;
}

export function SetCard({ n, result, locked }: { n: Part; result: NodeResult | undefined; locked: boolean }) {
  const nodes = useApp((s) => s.project.nodes);
  const stamp = stampFor(n, nodes);
  const cutter = n.kind === 'stamp' ? Object.values(nodes).find((c): c is CutterNode => c?.kind === 'cutter' && c.stampId === n.id) : undefined;
  const info = result?.info;
  const size = result?.bounds ? aabb.size(result.bounds) : null;
  const editArtwork = () => {
    if (!stamp) return;
    if (useWorkspace.getState().view === '3d') setPrefs({ view: 'split' });
    showStamp(stamp.id);
  };
  const what = n.kind === 'stamp' ? 'Stamp' : n.kind === 'cutter' ? 'Cutter' : 'Handle';
  return (
    <div className="set-card" data-testid="set-card">
      {n.kind === 'stamp' && info && !result?.error ? (
        <p className="set-size" data-testid="stamp-info">
          Stamp {fmt(info.widthMm!, 2)} × {fmt(info.depthMm!, 2)} × {fmt(info.heightMm!, 2)} mm
          {info.minRemainingMm !== undefined && <> · {fmt(info.minRemainingMm, 2)} mm left under the engravings</>}
        </p>
      ) : size && !result?.error ? (
        <p className="set-size" data-testid="part-size">{what} {fmt(size[0], 2)} × {fmt(size[1], 2)} × {fmt(size[2], 2)} mm</p>
      ) : null}
      {n.kind === 'stamp' && (
        <p className="set-source">
          {n.artwork.text
            ? <>“{n.artwork.text.content.length > 40 ? n.artwork.text.content.slice(0, 40) + '…' : n.artwork.text.content}” · {n.artwork.text.fontName}, capitals {fmt(n.artwork.text.capHeightMm)} mm</>
            : n.artwork.source ? <>From {n.artwork.source.fileName}</> : <>Drawn artwork</>}
        </p>
      )}
      <div className="set-actions">
        {stamp && (
          <button type="button" className="btn btn-primary" data-testid="set-edit-artwork" onClick={editArtwork}>
            <PenLine size={14} aria-hidden /> Edit artwork
          </button>
        )}
        {n.kind === 'stamp' && !n.artwork.text && (
          <button type="button" className="btn" disabled={locked} data-testid="stamp-replace-artwork" title="Put another picture on this stamp; its settings, cutter and handle stay" onClick={() => openPage('picture', n.id)}>
            <Image size={14} aria-hidden /> Replace picture…
          </button>
        )}
        {n.kind === 'stamp' && n.artwork.text && (
          <button type="button" className="btn" disabled={locked} data-testid="stamp-edit-text" onClick={() => openPage('text', n.id)}>
            <Type size={14} aria-hidden /> Edit text…
          </button>
        )}
      </div>
      {stamp && <SetSwitches stamp={stamp} locked={locked} />}
      <p className="set-links">
        {n.kind === 'stamp' && cutter && <button type="button" className="link-btn" onClick={() => A.setSelection([cutter.id])}>Cutter: {cutter.name}</button>}
        {n.kind === 'cutter' && (stamp
          ? <button type="button" className="link-btn" onClick={() => A.setSelection([stamp.id])}>Fits around {stamp.name}</button>
          : <span className="hint">Its stamp was deleted.</span>)}
      </p>
    </div>
  );
}

/**
 * The set's parts on an existing set (owner 2026-12-15): the same Cutter, Handle and Twist lock
 * switches as when making one. Each change is one undo step; no handle means no recess.
 */
function SetSwitches({ stamp, locked }: { stamp: StampNode; locked: boolean }) {
  const project = useApp((s) => s.project);
  const parts = setPartsOf(project, stamp.id);
  const value: SetPartsValue = {
    cutter: parts.cutterIds.length > 0,
    handle: parts.handleIds.length > 0 || stamp.settings.recess.enabled,
    lock: isTwistLock(stamp.settings.standard),
  };
  const change = (v: SetPartsValue) => {
    try {
      commands.setSetParts(docStore, stamp.id, { cutter: v.cutter, handle: v.handle, lock: v.lock });
      // A removed part leaves the selection.
      const sel = useApp.getState().selection.filter((id) => docStore.project.nodes[id]);
      if (sel.length !== useApp.getState().selection.length) A.setSelection(sel.length ? sel : [stamp.id]);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'warning');
    }
  };
  return (
    <fieldset className="set-switches" disabled={locked} data-testid="set-switches">
      <legend className="sr-only">Parts of this set</legend>
      <SetParts value={value} onChange={change} prefix="set" />
    </fieldset>
  );
}
