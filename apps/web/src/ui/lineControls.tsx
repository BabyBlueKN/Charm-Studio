/** What the floating box and the properties share: the words and the three choices for the inside of a piece (W-66). */
import { useEffect, useMemo } from 'react';
import type { CookieDesign, StampNode } from '@charm-studio/document';
import type { Inside, LineView } from '../state/designOps';
import { openLines, setLines, shownLines, useLines } from '../state/lineMarks';

/** The lines of the chosen pieces; null until they are measured. */
export function useLineView(stamp: StampNode, ids: readonly string[], design?: CookieDesign): LineView | null {
  const open = useLines((s) => s.open), facts = useLines((s) => s.facts), asked = useLines((s) => s.asked), key = ids.join();
  useEffect(() => openLines(stamp, ids, design), [stamp, design, key]); // eslint-disable-line react-hooks/exhaustive-deps -- the names of the pieces, not the array
  return useMemo(() => (open?.stampId === stamp.id && open.ids.join() === key ? shownLines({ open, facts, asked }) : null), [open, facts, asked, stamp.id, key]);
}

export function lineNote(v: LineView, emboss: boolean): string | null {
  switch (v.note) {
    case 'thinnest': return 'The thinnest lines stay as they are.';
    case 'room': return 'Some lines have no room to get thicker.';
    case 'areas': return 'Filled areas, such as eyes, keep their size.';
    case 'filled': return v.tooSmall ? 'This is filled, and too small to be hollow.' : 'This is filled, not a line. Choose Hollow to give it a line.';
    case 'island': return emboss ? null : 'A small ring can hold on to the dough inside it.';
    case 'even': return 'These lines are smooth already.';
    default: return v.tooSmall ? 'Too small to be hollow.' : null;
  }
}

const WORDS: Record<Inside, [string, string]> = {
  drawn: ['As drawn', 'The inside as it was drawn'],
  filled: ['Filled', 'Nothing cut out of the inside'],
  hollow: ['Hollow', 'Only a line along the edge'],
};

export function InsideChoice({ view, disabled, small }: { view: LineView; disabled: boolean; small?: boolean }) {
  return (
    <div className={small ? 'segmented' : 'segmented mine-switch'} role="group" aria-label={view.inside === null ? 'Inside, mixed' : 'Inside'} style={{ margin: 0 }}>
      {view.choices.map((c) => (
        <button key={c} type="button" className={view.inside === c ? 'on' : ''} aria-pressed={view.inside === c} data-testid={`${small ? 'box' : 'piece'}-inside-${c}`}
          disabled={disabled || (c === 'hollow' && view.tooSmall)} title={c === 'hollow' && view.tooSmall ? 'Too small to be hollow' : WORDS[c][1]}
          style={small ? { height: 32, padding: '0 4px', fontSize: 12 } : undefined}
          onClick={() => { if (view.inside !== c) void setLines({ inside: c }); }}>{WORDS[c][0]}</button>
      ))}
    </div>
  );
}
