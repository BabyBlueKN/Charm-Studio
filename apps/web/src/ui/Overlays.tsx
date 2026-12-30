import { useState } from 'react';
import { CircleAlert, CircleCheck, History, Info, TriangleAlert, X } from 'lucide-react';
import { useApp } from '../state/app';
import { recover } from '../state/actions';
import { plainMessage } from '../state/wording';
import { dialogFocus } from './dialogFocus';
import { Details } from './Problem';
import { useLengths } from '../state/units';
import { Tap } from './Tap';

type Toast = ReturnType<typeof useApp.getState>['toasts'][number];
const ICON = { info: Info, success: CircleCheck, warning: TriangleAlert, error: CircleAlert } as const;

/**
 * Short messages, in plain words whatever raised them; the technical text is under Details. A
 * message whose details are open stays until it is closed.
 */
export function Toasts() {
  const L = useLengths();
  const toasts = useApp((s) => s.toasts);
  const [held, setHeld] = useState<Toast[]>([]);
  const shown = [...held.filter((h) => !toasts.some((t) => t.id === h.id)), ...toasts].sort((a, b) => a.id - b.id);
  const close = (id: number) => {
    setHeld((h) => h.filter((t) => t.id !== id));
    useApp.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  };
  return (
    <div className="toasts" role="status" aria-live="polite">
      {shown.map((t) => {
        const { text, details } = plainMessage(t.text);
        const Icon = ICON[t.kind];
        return (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            <Icon size={18} aria-hidden="true" />
            <div>
              <Tap>{L.text(text)}</Tap>
              {t.action && <button type="button" className="toast-action" data-testid="toast-action" onClick={() => { t.action!.run(); close(t.id); }}>{t.action.label}</button>}
              {details && <Details text={L.text(details)} onToggle={(open) => setHeld((h) => [...h.filter((x) => x.id !== t.id), ...(open ? [t] : [])])} />}
            </div>
            <button type="button" className="icon-btn tiny" aria-label="Close this message" title="Close" onClick={() => close(t.id)}><X size={14} /></button>
          </div>
        );
      })}
    </div>
  );
}

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

export function RecoveryDialog({ device = 'computer' }: { device?: 'computer' | 'phone' }) {
  const r = useApp((s) => s.recovery);
  if (!r) return null;
  return (
    <div className="modal-backdrop">
      <div ref={dialogFocus} tabIndex={-1} className="modal" role="alertdialog" aria-modal="true" aria-labelledby="rec-title" aria-describedby="rec-text">
        <div className="modal-head">
          <h2 id="rec-title"><History size={18} /> Bring back your design?</h2>
        </div>
        <div className="recover-text" id="rec-text">
          <p>Charm Studio closed before you saved <strong>{r.name}</strong>. We kept a copy on this {device} from {when(r.savedAt)}.</p>
          <p className="hint">If you delete the copy, it cannot be brought back.</p>
        </div>
        <div className="modal-actions finish-actions">
          <button type="button" className="btn" onClick={() => void recover(false)} data-testid="recover-discard">Delete the copy</button>
          <button type="button" className="btn btn-primary" onClick={() => void recover(true)} data-testid="recover">Bring it back</button>
        </div>
      </div>
    </div>
  );
}
