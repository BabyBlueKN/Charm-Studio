/**
 * The one help mark of the app (W-69): a small round "?" beside a title or a label, with the
 * explanation that would otherwise take a line of the panel. It opens by click, tap, Enter or
 * Space and closes by Escape, by a press elsewhere, or on the mark again. Never for a warning, a
 * fault or a result: those stay in sight (docs/design/FRIENDLY_UI.md).
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Tap } from './Tap';

/** Room to the edge of the window and to the mark, px. */
const EDGE = 8, GAP = 6;

/** Where the text goes: under the mark, over it where there is more room, and always inside the window. */
export function placeHelp(mark: { left: number; right: number; top: number; bottom: number }, size: { width: number; height: number }, room: { width: number; height: number }): { left: number; top: number } {
  const middle = (mark.left + mark.right) / 2 - size.width / 2;
  const left = Math.max(EDGE, Math.min(middle, room.width - size.width - EDGE));
  const under = mark.bottom + GAP, over = mark.top - GAP - size.height;
  const top = under + size.height <= room.height - EDGE || over < EDGE ? under : over;
  return { left, top: Math.max(EDGE, Math.min(top, room.height - size.height - EDGE)) };
}

/** Several sentences, each on a line of its own. */
export const helpLines = (...lines: (string | false | null | undefined)[]): ReactNode => lines.filter(Boolean).map((l) => <span key={l as string} className="help-line">{l}</span>);

export function HelpMark({ what, name = `What is ${what}?`, children, testId }: {
  /** Completes "What is …?". */ what?: string;
  /** The whole question, where "What is …?" does not fit. */ name?: string;
  children: ReactNode; testId?: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const mark = useRef<HTMLButtonElement>(null), text = useRef<HTMLSpanElement>(null), id = useId();

  useLayoutEffect(() => {
    if (!open) return;
    const box = text.current!;
    // On top of everything, so that no panel cuts it off. Older browsers show it in place.
    box.showPopover?.();
    const place = () => {
      const at = mark.current!.getBoundingClientRect();
      const to = placeHelp(at, box.getBoundingClientRect(), { width: document.documentElement.clientWidth, height: window.innerHeight });
      box.style.left = `${to.left}px`;
      box.style.top = `${to.top}px`;
    };
    place();
    const moved = (e: Event) => { if (!(e.target instanceof Node) || !box.contains(e.target)) place(); };
    window.addEventListener('scroll', moved, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', moved, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const ours = (t: EventTarget | null) => t instanceof Node && (mark.current!.contains(t) || text.current!.contains(t));
    const away = (e: Event) => { if (!ours(e.target)) setOpen(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Only the text closes, not the dialog or the choice it is about.
      e.preventDefault();
      e.stopImmediatePropagation();
      setOpen(false);
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('focusin', away, true);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('focusin', away, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [open]);

  return (
    <span className="help" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <button ref={mark} type="button" className="help-mark" aria-label={name} aria-expanded={open} aria-controls={open ? id : undefined} aria-describedby={open ? id : undefined} data-testid={testId}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); }}
        onClick={(e) => { e.preventDefault(); setOpen(!open); }}><span aria-hidden>?</span></button>
      {/* Always on the page, so that a screen reader says what comes into it. */}
      <span aria-live="polite">{open && <span ref={text} id={id} popover="manual" className="help-text" data-testid="help-text"><Tap>{children}</Tap></span>}</span>
    </span>
  );
}
