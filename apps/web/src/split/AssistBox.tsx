/** AI assist on the screen (docs/design/AI_ASSIST.md): its check box beside Split it for me, and in the plan what it is doing and what it changed. */
import { Bot, RefreshCw, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { assistDefaults } from '@charm-studio/defaults';
import { connect, useHelper } from '../ai/pairing';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { assistPlan, canTakeBack, NOT_HERE, setAssist, SIGN_IN, stopAssist, undoAssist, undoChange, useAssist, whyNot } from './assist';
import { useModel, type PlanState } from './model';

/** Why it cannot help now, with the one thing to do about it. */
function Why({ why }: { why: string }) {
  const checking = useHelper((h) => h.checking);
  return <div role="status" data-testid="assist-why"><p className="hint">{why}{why === NOT_HERE || why === SIGN_IN ? ' Splitting works without it.' : ''}</p>
    {why === SIGN_IN && <button type="button" className="btn" disabled={checking} data-testid="assist-check" onClick={() => void connect()}><RefreshCw aria-hidden /> Check again</button>}</div>;
}
/** One line while it is off, so that the step needs no scrolling; that pictures are sent is said under it as soon as it is ticked, before anything is. */
export function AssistBox() {
  const on = useAssist((a) => a.on), h = useHelper(), no = on ? whyNot(h) : null, { available, paired, checking } = h;
  // Ticked the last time: looked up once, so that the reason is there before it is needed.
  useEffect(() => { if (on && !available && !paired && !checking) void connect(); }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="assist-box">
      <label className="check"><input type="checkbox" checked={on} data-testid="assist-on" onChange={(e) => setAssist(e.target.checked)} /> AI assist{' '}
        <HelpMark name="What does AI assist do?">{helpLines('First the app plans and checks the parts by itself. Then pictures of the model are sent to Claude or Codex, which looks at the plan and mends it. You see what it changed and can undo each change. Nothing is cut before you say so.', `It takes some minutes, ${assistDefaults.minutes} at most, and uses your own Claude or Codex allowance.`)}</HelpMark></label>
      {on && <p className="hint">Claude or Codex looks at the result and mends it. Pictures of the model are sent to them.</p>}
      {no && <Why why={no} />}
    </div>
  );
}

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** At the top of the plan. Nothing while the box is off and it changed nothing. */
export function AssistPanel({ plan, blocked }: { plan: PlanState; blocked: boolean }) {
  const { on, running, report, why } = useAssist(), busy = useModel((s) => !!s.busy), [, tick] = useState(0);
  useEffect(() => { if (!running) return; const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, [running]);
  if (running) {
    return (
      <div className="assist-panel" data-testid="assist-running">
        <p role="status"><span className="spinner" aria-hidden /> <strong>AI assist</strong> {running.stopping ? 'Stopping…' : running.doing}</p>
        <p className="hint">{running.round > 0 && `Round ${running.round} of ${assistDefaults.rounds} at most, `}{clock((Date.now() - running.since) / 1000)}</p>
        {running.round > 0 && <button type="button" className="btn" disabled={running.stopping} data-testid="assist-stop" onClick={stopAssist}>Stop</button>}
      </div>
    );
  }
  const again = <button type="button" className="btn" disabled={blocked || busy} data-testid="assist-again" onClick={() => void assistPlan()}><Bot aria-hidden /> {report ? 'Look again' : 'Ask AI assist'}</button>;
  if (!report) return on ? <div className="assist-panel">{why && <Why why={why} />}{again}</div> : null;
  const free = canTakeBack(report, plan), { changes, left, takenBack, used } = report;
  return (
    <div className="assist-panel" data-testid="assist-report">
      <h3>What AI assist changed</h3>
      {report.cut && <p className="hint" role="status" data-testid="assist-cut">It ended early: {report.cut}</p>}
      {changes.length === 0 && !report.cut && <p className="hint">Nothing. The plan stays as the app made it.</p>}
      {changes.length > 0 && <ul className="assist-list">{changes.map((c) => (
        <li key={c.id} data-testid="assist-change"><span><strong>{c.words}</strong>{c.why && <small>{c.why}</small>}</span>
          <button type="button" className="icon-btn" disabled={blocked || !free} title="Undo this change" aria-label={`Undo: ${c.words}`} onClick={() => void undoChange(c.id)}><Undo2 aria-hidden /></button></li>))}</ul>}
      {left.length > 0 && <><h4>Please look at this yourself</h4><ul className="assist-left" data-testid="assist-left">{left.map((l, i) => <li key={i}>{l}</li>)}</ul></>}
      <p className="hint">Places the app itself found wrong: {report.faults[0]} before, {report.faults[1]} after. {clock(report.seconds)} with {report.agent}.{' '}
        <HelpMark name="What was tried and taken back?">{helpLines(takenBack.length ? takenBack.join('\n') : 'Every step held.', used ? `It read ${used.read.toLocaleString('en-US')} tokens and wrote ${used.written.toLocaleString('en-US')}.` : 'How much allowance it took is not known.')}</HelpMark></p>
      {!free && changes.length > 0 && <p className="hint">You changed the plan since, so these changes cannot be undone one by one any more. Undo in the plan still works.</p>}
      <div className="row-buttons">{changes.length > 0 && <button type="button" className="btn" disabled={blocked || !free} data-testid="assist-undo" onClick={undoAssist}><Undo2 aria-hidden /> Undo all of it</button>}{again}</div>
    </div>
  );
}
