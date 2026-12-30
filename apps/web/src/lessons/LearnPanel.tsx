/** The list of short lessons (W-38), with a tick at the ones that are done. Opened from Help and from the start pages only. */
import { Check, GraduationCap, Play, X } from 'lucide-react';
import { useApp } from '../state/app';
import { useJoined } from '../state/joined';
import { APP_TABS, type WorkspaceId } from '../state/uiMode';
import { dialogFocus, trapTab } from '../ui/dialogFocus';
import { LESSONS } from './lessons';
import { startLesson, useLessons } from './run';
import './lessons.css';

/** With one tab for everything the lessons are sorted by what one makes. */
const KINDS: Record<WorkspaceId, string> = { cookie: 'Cookie cutters', editor: '3D models', splitter: '3D models: splitting' };

const openLearn = (): void => {
  useApp.setState({ helpOpen: false });
  useLessons.setState({ open: true });
};

/** The way in: the same words everywhere. */
export function LearnButton() {
  return <button type="button" className="link-btn learn-link" data-testid="learn-open" onClick={openLearn}><GraduationCap size={16} aria-hidden /> Learn with short lessons</button>;
}

export function LearnPanel() {
  const open = useLessons((s) => s.open), done = useLessons((s) => s.done), paused = useLessons((s) => s.paused), joined = useJoined();
  if (!open) return null;
  const close = (): void => useLessons.setState({ open: false });
  return (
    <div className="modal-backdrop" onClick={close}>
      <div ref={dialogFocus} tabIndex={-1} className="modal learn-panel" role="dialog" aria-modal="true" aria-labelledby="learn-title" data-testid="learn-panel" onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') close(); else trapTab(e, e.currentTarget); }}>
        <div className="modal-head">
          <h2 id="learn-title"><GraduationCap size={18} aria-hidden /> Short lessons</h2>
          <button type="button" className="icon-btn" aria-label="Close" title="Close (Esc)" onClick={close}><X size={18} /></button>
        </div>
        <p className="hint">Each lesson shows you one thing, and you do it yourself. It uses a design made for practice, so your own work is not changed. Stop whenever you like.</p>
        <p className="learn-count" data-testid="learn-count">{done.length} of {LESSONS.length} done</p>
        {APP_TABS.filter((t) => LESSONS.some((l) => l.space === t.id)).map((t) => (
          <section key={t.id} aria-labelledby={`learn-${t.id}`}>
            <h3 className="panel-title" id={`learn-${t.id}`}>{joined ? KINDS[t.id] : t.id === 'splitter' ? `${t.label}: splitting` : t.label}</h3>
            <ul className="learn-list">
              {LESSONS.filter((l) => l.space === t.id).map((l) => {
                const ready = done.includes(l.id), waits = !!paused[l.id];
                return (
                  <li key={l.id}>
                    <button type="button" className={ready ? 'done' : ''} data-testid={`learn-${l.id}`} onClick={() => void startLesson(l.id)}>
                      <span className="learn-mark">{ready ? <Check size={16} strokeWidth={3} aria-hidden /> : <Play size={14} aria-hidden />}</span>
                      <span className="learn-words"><strong>{l.title}</strong><span>{l.about}</span></span>
                      {(waits || ready) && <span className="learn-state">{waits ? 'Go on' : 'Done'}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
