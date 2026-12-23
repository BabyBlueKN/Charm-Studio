/** One line that opens: what a person may want to know, without a page full of it. */
import type { ReactNode } from 'react';
import { ChevronDown, CircleCheck, Info, SlidersHorizontal, TriangleAlert } from 'lucide-react';
import type { FlowIssue } from '../state/flow';
import type { PlainNote } from '../ui/plainIssues';
import { Problem } from '../ui/Problem';
import { PlainNotes } from '../ui/StartParts';

const ICON = { info: Info, look: TriangleAlert, fixed: CircleCheck, more: SlidersHorizontal } as const;
export function Fold({ title, tone = 'info', testId, children }: { title: string; tone?: keyof typeof ICON; testId?: string; children: ReactNode }) {
  const Icon = ICON[tone];
  return <details className={`phone-fold fold-${tone}`} data-testid={testId}><summary><Icon aria-hidden /><span>{title}</span><ChevronDown aria-hidden /></summary><div>{children}</div></details>;
}

/** What was found on the cookie. What stops it is said at once; the rest is one line. */
export function Notes({ notes, issues, onLeaveOut }: { notes: readonly PlainNote[]; issues: readonly FlowIssue[]; onLeaveOut?: () => void }) {
  const wrong = issues.filter((i) => i.severity === 'error'), looks = issues.filter((i) => i.severity !== 'error');
  const look = notes.filter((n) => n.tone === 'look').length + looks.length, all = notes.length + looks.length;
  return <>
    {wrong.map((i, k) => <div key={k} role="alert"><Problem message={i.message} severity="error" /></div>)}
    {!!all && <Fold testId="phone-notes" tone={look ? 'look' : 'fixed'} title={look > 1 ? `${look} things to look at` : look ? 'One thing to look at' : 'We put some small things right'}>
      <PlainNotes testId="phone-note-list" notes={notes} details={[]} action={(n) => n.fix === 'remove-thin' && onLeaveOut && <button type="button" onClick={onLeaveOut}>Leave them out</button>} />
      {looks.map((i, k) => <Problem key={k} message={i.message} severity={i.severity} />)}
    </Fold>}
  </>;
}
