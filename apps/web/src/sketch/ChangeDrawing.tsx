/** Changing the drawing of a cookie that is made (W-63): the button for it, and what is asked first when the cookie was changed since. */
import { useCallback, useRef } from 'react';
import { PencilRuler } from 'lucide-react';
import type { StampNode } from '@charm-studio/document';
import { dialogFocus, trapTab } from '../ui/dialogFocus';
import { helpLines, HelpMark } from '../ui/HelpMark';
import { changeCookieDrawing } from './cookieDrawing';

/** Nothing for a cookie that was not drawn. */
export function ChangeDrawing({ stamp, disabled }: { stamp: StampNode; disabled: boolean }) {
  if (!stamp.artwork.drawing) return null;
  return <button type="button" className="btn" disabled={disabled} title="Open the drawing of this cookie, with its lines, sizes and rules" data-testid="cookie-drawing" onClick={() => changeCookieDrawing(stamp.id)}><PencilRuler aria-hidden /> Change the drawing</button>;
}

/** The cookie is not as it was drawn any more: what the drawing brings back, before it is opened. */
export function AskFirst({ onOpen, onLeave }: { onOpen: () => void; onLeave: () => void }) {
  const box = useRef<HTMLDivElement | null>(null);
  const set = useCallback((el: HTMLDivElement | null) => { box.current = el; dialogFocus(el); }, []);
  return (
    <div className="modal-backdrop" onClick={onLeave}>
      <div ref={set} tabIndex={-1} className="modal shape-dialog" role="dialog" aria-modal="true" aria-labelledby="redraw-title" aria-describedby="redraw-text" data-testid="drawing-ask" onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') onLeave(); else trapTab(e, e.currentTarget); }}>
        <div className="modal-head"><h2 id="redraw-title">This cookie was changed after it was drawn</h2></div>
        <p id="redraw-text">The drawing brings back the shape and the lines as you drew them.{' '}
          <HelpMark name="What does the drawing bring back?" testId="drawing-ask-help">{helpLines('Pieces you moved, added, made thicker or took apart since then are replaced.', 'The size, name, colours, handle and settings stay.', 'Nothing changes until you press “Use this drawing”, and Undo takes that back.')}</HelpMark>
        </p>
        <div className="modal-actions">
          <button type="button" className="btn" data-testid="drawing-leave" onClick={onLeave}>Leave the cookie as it is</button>
          <button type="button" className="btn btn-primary" data-testid="drawing-open" onClick={onOpen}>Open the drawing</button>
        </div>
      </div>
    </div>
  );
}
