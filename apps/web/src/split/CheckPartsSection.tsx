/**
 * "Check before printing" (CX-49): one button looks at all parts for walls too thin to print, parts that run into each other and parts
 * that cannot be pushed into place. Every finding is marked in red on the model; a click on it chooses its part and turns the view there.
 */
import { ChevronRight, ClipboardCheck, Eye, EyeOff } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import { useLengths } from '../state/units';
import { HelpMark } from '../ui/HelpMark';
import { goToStep } from './side';
import { Section, unfold } from '../ui/Section';
import { ESTIMATE, checkSummary, groupedFaults, faultWords, lookedFor, verdictWords } from './beforePrint';
import { hasMagnets } from './magnets';
import { cutFindings, markFindings, partNamed, showFault, triedNow, tryParts, useModel } from './model';

export function CheckSummary() {
  const s = useModel(), tried = triedNow(s);
  if (s.plan || s.plane || s.choice || s.dots || s.spots || s.base || s.pegPick || s.dividing || s.mend) return null;
  const faults = tried?.faults ?? cutFindings(s);
  return <>
    {faults.map((f, i) => f.kind === 'cut' && <div className="check-line" key={i}>
      <span>{f.message}</span>
      <button type="button" className="btn small" disabled={!!s.busy} onClick={() => showFault(s.marking === 'parts' && s.tried?.shown === i ? null : i, faults)}>{s.marking === 'parts' && s.tried?.shown === i ? 'Hide' : 'Show me'}</button>
    </div>)}
    {tried && <button type="button" className={`check-verdict check-line ${tried.faults.some((f) => !f.flake) ? 'warn' : 'ok'}`} disabled={!!s.busy} data-testid="parts-summary" onClick={(e) => {
      goToStep('save');
      unfold('model-before-print');
      markFindings();
      e.currentTarget.parentElement?.querySelector('.side-scroll')?.scrollTo(0, 0);
    }}><ClipboardCheck aria-hidden /> {checkSummary(tried.faults)} <ChevronRight aria-hidden /></button>}
  </>;
}

export function BeforePrintSection() {
  const s = useModel(), L = useLengths(), { now, busy, health, marking } = s, tried = triedNow(s), { nozzleMm } = splitterDefaults.project;
  if (now.parts.length < 2 || (health && !health.ready)) return null;
  const name = (key: string): string => { const p = now.parts.find((o) => o.key === key); return p ? partNamed(s, p) : 'another part'; };
  const verdict = tried && verdictWords(tried.faults, now.parts.length), marked = marking === 'parts';
  return (
    <Section kind="shape" icon={ClipboardCheck} title="Check before printing" id="model-before-print" one="save" force={marking === 'parts'} help="Looks at all parts for thin walls, and whether they go together. It takes a few seconds and changes nothing.">
      <div className="parts-check">
        <button type="button" className={tried ? 'btn' : 'btn btn-primary btn-main'} disabled={!!busy} data-testid="before-print-go" onClick={() => void tryParts()}><ClipboardCheck aria-hidden /> {tried ? 'Check again' : 'Check the parts'}</button>
        {verdict && <p role="status" className={`check-verdict ${verdict.tone}`} data-testid="before-print-verdict">{verdict.text}</p>}
        {tried && (tried.faults.length > 0 ? (
          <ol className="check-issues" data-testid="before-print-list">
            {groupedFaults(tried.faults).map((group) => {
              const i = marked && tried.shown !== null && group.includes(tried.shown) ? tried.shown : group[0]!, f = tried.faults[i]!;
              const w = faultWords(f, name, L.len, nozzleMm), on = marked && tried.shown === i;
              return (
                <li key={group[0]} className={on ? 'check-issue on' : 'check-issue'} data-testid="before-print-fault" data-kind={f.kind}>
                  <div className="check-issue-head">
                    <span className={`tag tag-${w.tone}`}>{w.tag}{group.length > 1 && ' (' + group.length + ')'}</span>
                    <button type="button" className="btn small" disabled={!!busy} aria-pressed={on} aria-label={`${on ? 'Hide' : 'Show me'}: ${w.title}, ${w.tag}`} data-testid="before-print-show" onClick={() => showFault(on ? null : i)}>{on ? <EyeOff aria-hidden /> : <Eye aria-hidden />} {on ? 'Hide' : 'Show me'}</button>
                  </div>
                  <strong>{w.title}</strong>
                  <span>{w.what} <HelpMark what={w.tag} name="What can I do?">{w.fix}</HelpMark></span>
                </li>
              );
            })}
          </ol>
        ) : <p className="hint" data-testid="before-print-none">{lookedFor(nozzleMm, hasMagnets(s.joined?.magnets), tried.colors)}</p>)}
        {tried && <p className="hint" data-testid="before-print-estimate">{ESTIMATE}</p>}
      </div>
    </Section>
  );
}
