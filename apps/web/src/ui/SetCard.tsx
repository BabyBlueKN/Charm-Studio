/**
 * The top of the properties panel for a cookie set's parts (W-14): what the part is, its finished
 * size, and the two or three things people do next with it. Settings come below.
 */
import { LockChoices } from './LockChoices';
import { isGluedMount, takesPlateHandle } from '@charm-studio/defaults';
import { aabb } from '@charm-studio/core';
import { type CutterNode, type HandleNode, type StampNode, sharedHandleOf } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel';
import { Image, PenLine, Ruler, Type } from 'lucide-react';
import { toast, useApp } from '../state/app';
import { Section } from './Section';
import { SetParts, type SetPartsValue } from './SetParts';
import * as A from '../state/actions';
import { openPage } from '../state/pages';
import { changeSetParts, partsValue } from './setPartsChange';
import { editPicture, stampFor } from './stampActions';
import { useLengths } from '../state/units';

type Part = StampNode | CutterNode | HandleNode;

export function SetCard({ n, result, locked }: { n: Part; result: NodeResult | undefined; locked: boolean }) {
  const L = useLengths();
  const nodes = useApp((s) => s.project.nodes);
  const stamp = stampFor(n, nodes);
  const cutter = n.kind === 'stamp' ? Object.values(nodes).find((c): c is CutterNode => c?.kind === 'cutter' && c.stampId === n.id) : undefined;
  const info = result?.info;
  const size = result?.bounds ? aabb.size(result.bounds) : null;
  const what = n.kind === 'stamp' ? 'Stamp' : n.kind === 'cutter' ? 'Cutter' : 'Handle';
  return (
    <div className="set-card" data-testid="set-card">
      {n.kind === 'stamp' && info && !result?.error ? (
        <p className="set-size" data-testid="stamp-info">
          Stamp {L.size([info.widthMm!, info.depthMm!, info.heightMm!], 2)}
          {info.minRemainingMm !== undefined && <> · {L.len(info.minRemainingMm, 2)} left under the engravings</>}
        </p>
      ) : size && !result?.error ? (
        <p className="set-size" data-testid="part-size">{what} {L.size(size, 2)}</p>
      ) : null}
      {n.kind === 'stamp' && (
        <p className="set-source">
          {n.artwork.text
            ? <>“{n.artwork.text.content.length > 40 ? n.artwork.text.content.slice(0, 40) + '…' : n.artwork.text.content}” · {n.artwork.text.fontName}, capitals {L.len(n.artwork.text.capHeightMm)}</>
            : n.artwork.source ? <>From {n.artwork.source.fileName}</> : <>Drawn artwork</>}
        </p>
      )}
      <div className="set-actions">
        {stamp && (
          <button type="button" className="btn btn-primary" data-testid="set-edit-artwork" onClick={() => editPicture(stamp.id)}>
            <PenLine size={14} aria-hidden /> Edit the picture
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
        {stamp && (
          <button type="button" className="btn" data-testid="set-more-sizes" title="Add this cookie in other sizes; this one stays as it is" onClick={() => openPage('sizes', stamp.id)}>
            <Ruler size={14} aria-hidden /> More sizes…
          </button>
        )}
      </div>
      <p className="set-links">
        {n.kind === 'stamp' && cutter && <button type="button" className="link-btn" onClick={() => A.setSelection([cutter.id])}>Cutter: {cutter.name}</button>}
        {n.kind === 'cutter' && (stamp
          ? <button type="button" className="link-btn" onClick={() => A.setSelection([stamp.id])}>Fits around {stamp.name}</button>
          : <span className="hint">Its stamp was deleted.</span>)}
      </p>
      {stamp && <Section kind="parts" title="Parts in this set" id="set-parts"><SetSwitches stamp={stamp} locked={locked} /></Section>}
    </div>
  );
}

/**
 * The set's parts on an existing set (owner 2026-12-15): the same Cutter, Handle and Twist lock
 * switches as when making one, and the hole for the handle. Each change is one undo step.
 */
function SetSwitches({ stamp, locked }: { stamp: StampNode; locked: boolean }) {
  const project = useApp((s) => s.project);
  const value = partsValue(project, stamp);
  const change = (v: SetPartsValue) => {
    // Only what the user switched: the rest of the set stays exactly as it is.
    const want = Object.fromEntries((Object.keys(v) as (keyof SetPartsValue)[]).filter((k) => v[k] !== value[k]).map((k) => [k, v[k]]));
    const error = changeSetParts(stamp, want);
    if (error) toast(error, 'warning');
  };
  return (
    <fieldset className="set-switches" disabled={locked} data-testid="set-switches">
      <legend className="sr-only">Parts of this set</legend>
      <SetParts value={value} onChange={change} prefix="set" glued={isGluedMount(stamp.settings.standard)} plate={takesPlateHandle(stamp.settings.standard)} shared={!!sharedHandleOf(project, stamp.id)} />
      <LockChoices value={value} prefix="set" onChange={(v) => {
        const error = changeSetParts(stamp, v);
        if (error) toast(error, 'warning');
      }} />
    </fieldset>
  );
}
