/** A list that opens from below. It covers the choices and never the cookie above them, so what is changed there is seen at once. */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, X } from 'lucide-react';

/** Pulled down this far (px) it closes. */
const PULL = 70;

export function Sheet({ title, onClose, onBack, testId, children }: { title: string; onClose: () => void; /** One list further in: the way back to the one before. */ onBack?: (() => void) | undefined; testId?: string; children: ReactNode }) {
  const id = useId(), box = useRef<HTMLElement>(null), [pull, setPull] = useState<{ from: number; by: number } | null>(null);
  // Another list is read from its start, and a screen reader hears its name.
  useEffect(() => { box.current?.focus({ preventScroll: true }); box.current?.querySelector('.phone-sheet-body')?.scrollTo(0, 0); }, [title]);
  // With very large letters the page is one long column: then the picture above is brought back into sight.
  useEffect(() => {
    const page = box.current?.closest('.phone-app');
    if (page && getComputedStyle(page).display === 'block') [...page.querySelectorAll('.phone-stage')].find((s) => s.checkVisibility())?.scrollIntoView({ block: 'start' });
  }, []);
  return <section ref={box} className={`phone-sheet${pull ? ' held' : ''}`} role="dialog" aria-labelledby={id} tabIndex={-1} data-testid={testId} style={pull ? { transform: `translateY(${pull.by}px)` } : undefined}
    onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) (onBack ?? onClose)(); }}>
    <div className="phone-sheet-head"
      onPointerDown={(e) => { if (e.pointerType !== 'mouse' && e.isPrimary && !(e.target as Element).closest('button')) { e.currentTarget.setPointerCapture(e.pointerId); setPull({ from: e.clientY, by: 0 }); } }}
      onPointerMove={(e) => { if (pull) setPull({ ...pull, by: Math.max(0, e.clientY - pull.from) }); }}
      onPointerUp={(e) => { if (!pull) return; setPull(null); if (e.clientY - pull.from > PULL) onClose(); }} onPointerCancel={() => setPull(null)}>
      {onBack && <button type="button" aria-label="Back to the list" onClick={onBack}><ChevronLeft aria-hidden /></button>}
      <h2 id={id}>{title}</h2>
      <button type="button" aria-label="Close" onClick={onClose}><X aria-hidden /></button>
    </div>
    <div className="phone-sheet-body" tabIndex={0}>{children}</div>
  </section>;
}
