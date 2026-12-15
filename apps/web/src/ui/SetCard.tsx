/**
 * The top of the properties panel for a cookie set's parts (W-14): what the part is, its finished
 * size, and the two or three things people do next with it. Settings come below.
 */
import { aabb } from '@charm-studio/core';
import type { CutterNode, HandleNode, StampNode } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel';
import { Image, PenLine, Type } from 'lucide-react';
import { useApp } from '../state/app';
import * as A from '../state/actions';
import { showStamp } from '../state/artwork';
import { openPage } from '../state/pages';
import { setPrefs, useWorkspace } from '../state/workspace';
import { fmt } from './expr';

type Part = StampNode | CutterNode | HandleNode;

/** The stamp a part belongs to (the stamp itself, or the one a cutter fits around). */
function stampFor(n: Part, nodes: Record<string, { kind: string } | undefined>): StampNode | null {
  if (n.kind === 'stamp') return n;
  if (n.kind === 'cutter' && n.stampId) {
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
          Stamp {fmt(info.widthMm!)} × {fmt(info.depthMm!)} × {fmt(info.heightMm!)} mm
          {info.minRemainingMm !== undefined && <> · {fmt(info.minRemainingMm)} mm left under the engravings</>}
        </p>
      ) : size && !result?.error ? (
        <p className="set-size" data-testid="part-size">{what} {fmt(size[0])} × {fmt(size[1])} × {fmt(size[2])} mm</p>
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
      <p className="set-links">
        {n.kind === 'stamp' && cutter && <button type="button" className="link-btn" onClick={() => A.setSelection([cutter.id])}>Cutter: {cutter.name}</button>}
        {n.kind === 'cutter' && (stamp
          ? <button type="button" className="link-btn" onClick={() => A.setSelection([stamp.id])}>Fits around {stamp.name}</button>
          : <span className="hint">Its stamp was deleted.</span>)}
      </p>
    </div>
  );
}
