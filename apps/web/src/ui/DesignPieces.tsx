/**
 * Stamp inspector: the artwork as separately editable pieces (schema 14 design). Each piece has
 * its own height; pieces can be hidden, deleted, and given one height together. Every change is
 * one undo step through state/design.
 */
import { useState } from 'react';
import { CircleDot, Eye, EyeOff, Trash2 } from 'lucide-react';
import type { StampNode } from '@charm-studio/document';
import { editDesign, fillPieceHoles, makePiecesEditable, setPieceHeight, type DesignResult } from '../state/design';
import { toast } from '../state/app';
import { NumberField } from './NumberField';
import { fmt } from './expr';
import { Section } from './Section';

const report = (r: DesignResult) => {
  if (!r.ok) toast(r.message, 'error');
};

export function DesignPieces({ n, locked }: { n: StampNode; locked: boolean }) {
  const d = n.artwork.design;
  const [picked, setPicked] = useState<string[]>([]);
  if (!d) {
    return (
      <Section title="Artwork pieces">
        <p className="hint">Edit each piece of the artwork on its own: its height, whether it is built, or remove it. The cookie keeps its size.</p>
        <button type="button" className="btn" disabled={locked} data-testid="design-make-pieces" onClick={() => report(makePiecesEditable(n))}>
          Edit pieces separately
        </button>
      </Section>
    );
  }
  const heightOf = new Map(d.treatments.map((t) => [t.id, t]));
  const live = picked.filter((id) => d.entities.some((e) => e.id === id));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const setHeight = (ids: string[], h: number) => report(editDesign(n, ids.length > 1 ? `Set ${ids.length} pieces to ${fmt(h)} mm` : `Set piece height ${fmt(h)} mm`, (x) => setPieceHeight(x, ids, h)));
  return (
    <Section title={`Artwork pieces (${d.entities.length})`}>
      {live.length > 1 && (
        <NumberField label={`Height of ${live.length} selected`} value={heightOf.get(d.entities.find((e) => e.id === live[0])!.treatmentId)!.heightMm} unit="mm" min={0.1} step={0.1} disabled={locked} testId="design-selected-height" onCommit={(v) => setHeight(live, v)} />
      )}
      <ul className="design-pieces" data-testid="design-pieces">
        {d.entities.map((e, i) => {
          const t = heightOf.get(e.treatmentId)!;
          return (
            <li key={e.id} className={live.includes(e.id) ? 'on' : ''} data-testid={`design-piece-${i}`}>
              <label className="check">
                <input type="checkbox" checked={live.includes(e.id)} onChange={() => toggle(e.id)} aria-label={`Select ${e.name ?? `piece ${i + 1}`}`} />
                <span className={e.excluded ? 'muted' : ''}>{e.name ?? `Piece ${i + 1}`}{e.kind === 'stroke' ? ' (line)' : ''}{t.mode === 'hollow' ? ' (hollow)' : ''}</span>
              </label>
              <NumberField label="Height" value={t.heightMm} unit="mm" min={0.1} step={0.1} disabled={locked || e.locked === true} testId={`design-height-${i}`} onCommit={(v) => setHeight([e.id], v)} />
              {e.kind !== 'stroke' && e.holes.length > 0 ? (
                <button type="button" className="icon-btn" disabled={locked || e.locked === true} title="Fill its holes (make it solid)" data-testid={`design-fill-${i}`}
                  onClick={() => report(editDesign(n, `Fill ${e.name ?? 'piece'}`, (x) => void fillPieceHoles(x, [e.id])))}>
                  <CircleDot size={14} />
                </button>
              ) : <span />}
              <button type="button" className="icon-btn" disabled={locked || e.locked === true} title={e.excluded ? 'Build this piece' : 'Leave this piece out'} data-testid={`design-visible-${i}`}
                onClick={() => report(editDesign(n, e.excluded ? 'Include piece' : 'Leave piece out', (x) => {
                  const y = x.entities.find((z) => z.id === e.id)!;
                  if (y.excluded) delete y.excluded;
                  else y.excluded = true;
                }))}>
                {e.excluded ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
              <button type="button" className="icon-btn" disabled={locked || e.locked === true} title="Delete this piece" data-testid={`design-delete-${i}`}
                onClick={() => report(editDesign(n, `Delete ${e.name ?? 'piece'}`, (x) => {
                  x.entities = x.entities.filter((z) => z.id !== e.id);
                  const used = new Set(x.entities.map((z) => z.treatmentId));
                  x.treatments = x.treatments.filter((z) => used.has(z.id));
                }))}>
                <Trash2 size={14} />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="hint">Heights are measured from the top of the backing. Pieces of different heights must not overlap.</p>
    </Section>
  );
}
