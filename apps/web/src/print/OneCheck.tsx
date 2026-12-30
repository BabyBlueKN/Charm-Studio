/** "Check before saving" by the button that saves (brief 72): the eight questions in one line, all of them when asked for, and one button for each thing that can be put right. */
import { Fragment, useContext, useState, type ReactNode } from 'react';
import { CircleAlert, CircleCheck, CircleDashed, TriangleAlert } from 'lucide-react';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { useLengths } from '../state/units';
import { ShowPart } from './HoldCheck';
import { useLookFixes, type PostFix } from './lookFixes';
import { openRuleTest } from './ruleTest';
import { allWords, inOrder, lightOfAll, NAMES, type Answer, type CheckFix, type CheckRow, type Light } from './checkRules';

const ICON = { stop: CircleAlert, look: TriangleAlert, later: CircleDashed, good: CircleCheck } as const;
/** Never by color alone. */
const WORD: Readonly<Record<Light, string>> = { stop: 'Not good', look: 'Needs a look', later: 'Not known yet', good: 'Good' };
const FIX: Readonly<Record<CheckFix, (n: number) => string>> = { lay: (n) => (n === 1 ? 'Find a better side' : 'Find better sides'), ours: () => 'Our support', cut: () => 'Cut it', brim: (n) => (n === 1 ? 'Add a brim' : 'Add a brim to each'), foot: (n) => (n === 1 ? 'Add a joined foot' : 'Add a joined foot to each') };
/** So many lines are said; the others are counted. */
const FEW = 3;

export function OneCheck({ answers, children, idOf, onFix, disabled, subject, post, keyOf }: {
  answers: readonly Answer[];
  /** The lines of parts that may fall over or come off, with their buttons. */ children?: ReactNode;
  /** The id of a part on the plates that are drawn. */ idOf: (key: string) => string;
  onFix: (fix: CheckFix, parts: readonly string[]) => void; disabled: boolean;
  /** As in `useLookFixes`. */ subject: string; post?: PostFix | undefined; keyOf?: ((part: string) => string | undefined) | undefined;
}) {
  const L = useLengths(), show = useContext(ShowPart), [open, setOpen] = useState(false), fixes = useLookFixes(subject, post, keyOf), all = inOrder(answers), light = lightOfAll(all), Icon = ICON[light], rows = all.flatMap((a) => a.rows);
  const button = (r: CheckRow) => {
    const known = r.seen && fixes(r.seen.row, r.seen.plate);
    if (known) return 'run' in known ? <button type="button" className="link-btn" disabled={disabled} data-testid="check-fix" onClick={known.run}>{known.label}</button> : known.none;
    return [r.fix, r.also].map((fix) => fix && <Fragment key={fix}><button type="button" className="link-btn" disabled={disabled} data-testid="check-fix" onClick={() => { show?.(null); onFix(fix, r.parts); }}>{FIX[fix](r.parts.length)}</button> </Fragment>);
  };
  return (
    <section className="one-check" aria-label="Check before saving" data-testid="one-check" data-light={light}>
      <div className="one-check-top">
        <Icon aria-hidden /><strong role="status" data-testid="check-all">{allWords(all)}</strong>
        <button type="button" className="link-btn" aria-expanded={open} data-testid="check-open" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show all'}</button>
        <HelpMark name="What is checked?" testId="check-help">{helpLines(
          'Whether each part stands, is held to its last layer, begins in the air anywhere, is thin somewhere, touches the plate on enough, has a brim that touches, has room, and has time to cool.',
          'Red: prints have failed that way, so saving asks first. Yellow: it may spoil the print or a place.',
          'Some of it only the sliced layers show: press Show the layers.',
          'All of this is worked out. Only the limit for parts on a tip comes from prints that failed; the rest are careful guesses.',
        )}</HelpMark>
      </div>
      {open && <ul className="one-check-list" data-testid="check-list">{all.map((a) => { const Mark = ICON[a.light]; return <li key={a.id} data-check={a.id} data-light={a.light}><Mark role="img" aria-label={WORD[a.light]} /><span>{NAMES[a.id]}</span><em>{a.says}</em></li>; })}</ul>}
      {open && <button type="button" className="link-btn one-check-test" data-testid="check-test" onClick={openRuleTest}>Test the limits on your printer</button>}
      {children}
      {rows.length > 0 && <ul className="one-check-rows">{rows.slice(0, FEW).map((r) => (
        <li key={r.key} data-testid="check-row"><TriangleAlert aria-hidden /><span>{L.text(r.line)} <span>{button(r)}{show && r.parts.length === 1 && <button type="button" className="link-btn" data-testid="check-show" onClick={() => show(idOf(r.parts[0]!))}>Show it</button>}</span></span></li>
      ))}</ul>}
      {rows.length > FEW && <p className="print-hint">And {rows.length - FEW} more.</p>}
    </section>
  );
}
