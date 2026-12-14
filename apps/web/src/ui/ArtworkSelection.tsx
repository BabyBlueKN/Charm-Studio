/**
 * Properties of the selected artwork pieces (shown above the stamp's own properties): position,
 * size, rotation and raised height, all typed in millimetres. Position is the centre of the
 * selection in artwork coordinates; height is measured from the stamp's working face.
 */
import { useState } from 'react';
import { useApp } from '../state/app';
import { movePieces, rotatePieces, scalePieces, setPiecesHeight } from '../state/artwork';
import { piecesBounds } from '../state/design';
import { activeStamp, clearPieces, livePieces, useWorkspace } from '../state/workspace';
import { NumberField } from './NumberField';
import { Section } from './Section';

export function ArtworkSelection() {
  const stamp = useApp((s) => activeStamp(s.project, s.selection));
  const sel = useWorkspace((s) => s.pieceSel);
  const d = stamp?.artwork.design;
  const ids = livePieces(stamp, sel);
  const key = `${stamp?.id}:${ids.join(',')}`;
  const [turn, setTurn] = useState({ key: '', deg: 0 });
  if (!stamp || !d || !ids.length) return null;
  const b = piecesBounds(d, ids);
  if (!b) return null;
  const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2, w = b.max[0] - b.min[0], h = b.max[1] - b.min[1];
  const first = d.entities.find((e) => e.id === ids[0])!;
  const height = d.treatments.find((t) => t.id === first.treatmentId)?.heightMm ?? 0;
  const off = stamp.locked || ids.some((id) => d.entities.find((e) => e.id === id)?.locked);
  const name = ids.length === 1 ? (first.name ?? 'Artwork piece') : `${ids.length} artwork pieces`;
  return (
    <Section title="Selected artwork" id="artwork-selection">
      <p className="readout" data-testid="piece-name">
        {name} <button type="button" className="link-btn" onClick={clearPieces}>Clear</button>
      </p>
      <div className="grid-2">
        <NumberField label="X" value={cx} step={0.5} disabled={off} testId="piece-x" onCommit={(v) => void movePieces(stamp.id, ids, v - cx, 0)} />
        <NumberField label="Y" value={cy} step={0.5} disabled={off} testId="piece-y" onCommit={(v) => void movePieces(stamp.id, ids, 0, v - cy)} />
        <NumberField label="W" value={w} min={0.01} step={0.5} disabled={off || w <= 0} testId="piece-w" onCommit={(v) => void scalePieces(stamp.id, ids, v / w, [cx, cy])} />
        <NumberField label="H" value={h} min={0.01} step={0.5} disabled={off || h <= 0} testId="piece-h" onCommit={(v) => void scalePieces(stamp.id, ids, v / h, [cx, cy])} />
      </div>
      <NumberField label="Rotate by" value={turn.key === key ? turn.deg : 0} unit="deg" step={15} disabled={off} testId="piece-rotate"
        onCommit={(v) => {
          // The field shows the total turned since these pieces were selected; only the difference is applied.
          if (rotatePieces(stamp.id, ids, v - (turn.key === key ? turn.deg : 0))) setTurn({ key, deg: v });
        }} />
      <NumberField label="Raised height" value={height} min={0.1} step={0.1} disabled={off} testId="piece-height" onCommit={(v) => void setPiecesHeight(stamp.id, ids, v)} />
      <p className="hint">Width and height keep the proportions. Rotate by counts from when the pieces were selected. Height is measured from the stamp's working face, not from the build plate.</p>
    </Section>
  );
}
