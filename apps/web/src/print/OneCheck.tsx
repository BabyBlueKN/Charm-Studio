/** "Check before saving" by the button that saves (brief 72): the eight questions in one line, all of them when asked for, and one button for each thing that can be put right. */
import { Fragment, useContext, useState, type ReactNode } from 'react';
import { CircleAlert, CircleCheck, CircleDashed, TriangleAlert } from 'lucide-react';
import { create } from 'zustand';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { useLengths } from '../state/units';
import { ShowPart } from './HoldCheck';
import { useLookFixes, type PostFix } from './lookFixes';
import { openRuleTest } from './ruleTest';
import { allWords, inOrder, lightOfAll, NAMES, type Answer, type CheckFix, type CheckId, type CheckRow, type Light } from './checkRules';

const ICON = { stop: CircleAlert, look: TriangleAlert, later: CircleDashed, good: CircleCheck } as const;
/** Never by color alone. */
const WORD: Readonly<Record<Light, string>> = { stop: 'Not good', look: 'Needs a look', later: 'Not known yet', good: 'Good' };
const FIX: Readonly<Record<CheckFix, (n: number) => string>> = { lay: (n) => (n === 1 ? 'Find a better side' : 'Find better sides'), ours: () => 'Our support', cut: () => 'Cut it', brim: (n) => (n === 1 ? 'Add a brim' : 'Add a brim to each'), foot: (n) => (n === 1 ? 'Add a joined foot' : 'Add a joined foot to each') };
/** What was found, in one line that stands without the name of its question. */
export const lineOf = ({ id, light, says }: Answer): string => (light === 'good' || light === 'later' ? NAMES[id] : id === 'held' && !says.startsWith('Seen') ? `${says} the plate` : ['stands', 'held', 'thin', 'first', 'room'].includes(id) && !says.startsWith('Seen') ? says : `${NAMES[id]}: ${says.toLowerCase()}`);

/** One question in one line; what there is to do about it opens under it. `children`: that. */
export function CheckLine({ light, line, says, id, open, onOpen, children }: { light: Light; line: string; /** Beside it, for one that is good. */ says?: string | undefined; id: CheckId; open: boolean; onOpen: () => void; children?: ReactNode }) {
  const Mark = ICON[light];
  return (
    <li data-check={id} data-light={light} data-testid="check-line">
      <Mark role="img" aria-label={WORD[light]} /><span>{line}</span>{says && <em>{says}</em>}
      {children && <button type="button" className="link-btn" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'}: ${line}`} data-testid="check-more" onClick={onOpen}>{open ? 'Hide' : 'Show'}</button>}
      {children && open && <div className="one-check-says" data-testid="check-says">{children}</div>}
    </li>
  );
}

/** One such line by itself, where the other questions are not asked. */
export function OneLine({ children, ...line }: { id: CheckId; light: Light; line: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <ul className="one-check one-check-list"><CheckLine {...line} open={open} onOpen={() => setOpen(!open)}>{children}</CheckLine></ul>;
}

/** What is opened, for one model: the checks are away while the parts are laid anew, and what was opened is there again after it. */
const SHUT: { open: boolean; at: CheckId | null } = { open: false, at: null };
const useOpened = create<typeof SHUT & { of: string }>(() => ({ of: '', ...SHUT }));

export function OneCheck({ answers, told = {}, seen = [], idOf, onFix, disabled, subject, post, keyOf }: {
  answers: readonly Answer[];
  /** What else belongs to a question, with its buttons: the parts that may fall over or come off. */ told?: Partial<Record<CheckId, ReactNode>>; /** Their lines are there also when all is good. */ seen?: readonly CheckId[];
  /** The id of a part on the plates that are drawn. */ idOf: (key: string) => string;
  onFix: (fix: CheckFix, parts: readonly string[]) => void; disabled: boolean;
  /** As in `useLookFixes`. */ subject: string; post?: PostFix | undefined; keyOf?: ((part: string) => string | undefined) | undefined;
}) {
  const now = useOpened(), { open, at } = now.of === subject ? now : SHUT, set = (o: Partial<typeof SHUT>): void => useOpened.setState({ of: subject, open, at, ...o });
  const L = useLengths(), show = useContext(ShowPart), fixes = useLookFixes(subject, post, keyOf), all = inOrder(answers), light = lightOfAll(all), Icon = ICON[light], bad = (a: Answer): boolean => a.light === 'stop' || a.light === 'look';
  const button = (r: CheckRow) => {
    const known = r.seen && fixes(r.seen.row, r.seen.plate);
    if (known) return 'run' in known ? <button type="button" className="link-btn" disabled={disabled} data-testid="check-fix" onClick={known.run}>{known.label}</button> : known.none;
    return [r.fix, r.also].map((fix) => fix && <Fragment key={fix}><button type="button" className="link-btn" disabled={disabled} data-testid="check-fix" onClick={() => { show?.(null); onFix(fix, r.parts); }}>{FIX[fix](r.parts.length)}</button> </Fragment>);
  };
  return (
    <section className="one-check" aria-label="Check before saving" data-testid="one-check" data-light={light}>
      <div className="one-check-top">
        <Icon aria-hidden /><strong role="status" data-testid="check-all">{allWords(all)}</strong>
        <button type="button" className="link-btn" aria-expanded={open} data-testid="check-open" onClick={() => set({ open: !open })}>{open ? 'Fewer' : 'All 8'}</button>
        <HelpMark name="What is checked?" testId="check-help">{helpLines(
          'Whether each part stands, is held to its last layer, begins in the air anywhere, is thin somewhere, touches the plate on enough, has a brim that touches, has room, and has time to cool.',
          'Red: prints have failed that way, so saving asks first. Yellow: it may spoil the print or a place.',
          'Some of it only the sliced layers show: press Show the layers.',
          'All of this is worked out. Only the limit for parts on a tip comes from prints that failed; the rest are careful guesses.',
        )}</HelpMark>
      </div>
      {/* What was opened stays while it is worked on, also once it is good: what was done is taken back there. */}
      <ul className="one-check-list" data-testid="check-list">{all.filter((a) => open || bad(a) || a.id === at || seen.includes(a.id)).map((a) => (
        <CheckLine key={a.id} id={a.id} light={a.light} line={lineOf(a)} says={bad(a) ? undefined : a.says} open={at === a.id} onOpen={() => set({ at: at === a.id ? null : a.id })}>
          {(told[a.id] || a.rows.length > 0) && <>
            {told[a.id]}
            {a.rows.length > 0 && <ul className="one-check-rows">{a.rows.map((r) => (
              <li key={r.key} data-testid="check-row"><TriangleAlert aria-hidden /><span>{L.text(r.line)} <span>{button(r)}{show && r.parts.length === 1 && <button type="button" className="link-btn" data-testid="check-show" onClick={() => show(idOf(r.parts[0]!))}>Show it</button>}</span></span></li>
            ))}</ul>}
          </>}
        </CheckLine>
      ))}</ul>
      {open && <button type="button" className="link-btn one-check-test" data-testid="check-test" onClick={openRuleTest}>Test the limits on your printer</button>}
    </section>
  );
}
