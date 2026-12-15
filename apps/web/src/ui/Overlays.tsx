import { History } from 'lucide-react';
import { useApp } from '../state/app';
import { recover } from '../state/actions';
import { dialogFocus } from './dialogFocus';

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          {t.text}
          {t.action && <button type="button" className="toast-action" data-testid="toast-action" onClick={() => { t.action!.run(); useApp.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) })); }}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}

export function RecoveryDialog() {
  const r = useApp((s) => s.recovery);
  if (!r) return null;
  return (
    <div className="modal-backdrop">
      <div ref={dialogFocus} tabIndex={-1} className="modal" role="alertdialog" aria-modal="true" aria-labelledby="rec-title">
        <div className="modal-head">
          <h2 id="rec-title"><History size={18} /> Recover unsaved work?</h2>
        </div>
        <p>
          The previous session ended unexpectedly. An autosave of <strong>{r.name}</strong> from{' '}
          {new Date(r.savedAt).toLocaleString()} is available.
        </p>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => void recover(false)}>Discard</button>
          <button type="button" className="btn btn-primary" onClick={() => void recover(true)} data-testid="recover">Recover</button>
        </div>
      </div>
    </div>
  );
}
