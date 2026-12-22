/**
 * "Will it print without support?" in Get ready to print (W-62b): the print check of the part as it stands, a one-line verdict, the
 * places in plain words with "Show me", what to try, and a colour map on the part in the 3D view while the answer is current. The
 * check runs in a worker (printing/checkPart.ts) and again whenever the part is turned or changed. Display only.
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { Project } from '@charm-studio/document';
import { bestWayUpSelection } from '../state/actions';
import { docStore, toast, useApp, viewportRef } from '../state/app';
import { useLengths } from '../state/units';
import { plainMessage } from '../state/wording';
import { checkPart, type CheckedPart } from '../printing/checkPart';
import {
  CHAMFER_HINT, LEGEND, PAINT_FALLBACK, PAINT_TOKENS, SHOWN_FALLBACK, SHOWN_TOKEN,
  fixesOf, focusBox, freeMiddle, issueLine, legendOf, lookFrom, verdictOf, type ShownIssue,
} from '../printing/printCheck';
import { useShownTheme } from './theme';

/** Places listed before "Show more". */
const FIRST_SHOWN = 5;

/** A theme colour of the page as it is drawn now. */
const token = (name: string, fallback: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

const message = (e: unknown): string => plainMessage(e instanceof Error ? e.message : String(e)).text;

export function PrintCheckSection({ project, id }: { project: Project; id: string }) {
  const node = project.nodes[id]!;
  const meshKey = useApp((s) => s.results.get(id)?.meshKey ?? null);
  // What the check depends on: the shape and where it stands. Supports, brim and the rest do not change it.
  const key = JSON.stringify([meshKey, node.transform, node.visible, node.role]);
  const [answer, setAnswer] = useState<{ key: string; check?: CheckedPart; error?: string }>();
  const [shown, setShown] = useState<{ check: CheckedPart; index: number } | null>(null);
  const [more, setMore] = useState(false);
  const [turning, setTurning] = useState(false);
  const [already, setAlready] = useState<string | null>(null);
  const section = useRef<HTMLElement>(null);
  /** Aborted when the section goes, so a way up worked out after that is not applied. */
  const gone = useRef<AbortController | null>(null);
  const theme = useShownTheme();
  const L = useLengths();
  const title = useId();

  useEffect(() => {
    const controller = new AbortController();
    void checkPart(id, controller.signal)
      .then((check) => { if (check) setAnswer({ key, check }); })
      .catch((e: unknown) => { if (!controller.signal.aborted) setAnswer({ key, error: message(e) }); });
    return () => controller.abort();
  }, [id, key]);
  useEffect(() => {
    const g = new AbortController();
    gone.current = g;
    return () => g.abort();
  }, []);

  const now = answer?.key === key ? answer : undefined, check = now?.check;
  // The map on the part, only while the answer is current; it goes with the dialog.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || !check) return;
    vp.setClassMap({ id, positions: check.positions, indices: check.indices, classes: check.paint, colours: PAINT_TOKENS.map((t, i) => token(t, PAINT_FALLBACK[i]!)) });
    return () => vp.setClassMap(null);
  }, [id, check, theme]);
  const place = shown && check && shown.check === check ? check.issues[shown.index] : undefined;
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || !place) return;
    vp.setClassFocus(place.triangles, token(SHOWN_TOKEN, SHOWN_FALLBACK));
    return () => vp.setClassFocus(null);
  }, [place, theme]);

  const showMe = (index: number) => {
    const vp = viewportRef.current, issue = check?.issues[index];
    if (!check || !vp || !issue) return;
    setShown({ check, index });
    const view = vp.renderer.domElement.getBoundingClientRect(), cover = section.current?.closest('dialog')?.getBoundingClientRect() ?? null;
    vp.fitAt(focusBox(issue.box, check.box), lookFrom(issue.facing, vp.cameraView().direction), freeMiddle(view, cover));
  };

  // The way up that needs least support, as the Way up list offers it; undo puts it back.
  const turn = async () => {
    const signal = gone.current?.signal;
    if (!signal) return;
    setTurning(true);
    try {
      const result = await bestWayUpSelection(id, 'least', signal);
      if (!result || signal.aborted) return;
      const was = docStore.project;
      result.choose(0);
      if (docStore.project === was) setAlready(key);
    } catch (e) {
      toast(message(e), 'error');
    } finally {
      setTurning(false);
    }
  };

  const verdict = check ? verdictOf(check.issues) : null;
  const fixes = check ? fixesOf(check.issues, node.kind !== 'mesh') : null;
  const list = check ? (more ? check.issues : check.issues.slice(0, FIRST_SHOWN)) : [];
  return <section ref={section} className="print-check" aria-labelledby={title} data-testid="print-check" data-ms={check ? Math.round(check.ms) : undefined} data-triangles={check?.triangles}>
    <h3 id={title}>Will it print without support?</h3>
    <p role="status" className={'check-verdict' + (verdict ? ' ' + verdict.tone : '')} data-testid="check-verdict">
      {verdict?.text ?? (now?.error ? 'Could not check this part.' : 'Checking where it needs support…')}
    </p>
    {now?.error && <p role="alert" className="hint warn">{now.error}</p>}
    {check && <>
      <ul className="check-legend" aria-label="Colours on the part">
        {legendOf(check.paint).map((p) => <li key={p}><span className={'check-swatch paint-' + p} aria-hidden="true" />{LEGEND[p]}</li>)}
      </ul>
      {list.length > 0 && <ol className="check-issues">
        {list.map((issue, i) => <Issue key={i} issue={issue} index={i} on={place === issue} onShow={showMe} len={(mm) => L.len(mm, 1)} text={L.text} />)}
      </ol>}
      {check.issues.length > FIRST_SHOWN && <button type="button" className="btn small" onClick={() => setMore(!more)}>
        {more ? 'Show fewer' : `Show ${check.issues.length - FIRST_SHOWN} more`}</button>}
      {fixes?.turn && <p className="check-fix">{already === key ? 'It already stands the way up that needs least support.'
        : <>Try another way up: <button type="button" className="btn small" data-testid="check-turn" disabled={turning} onClick={() => void turn()}>
          {turning ? 'Turning…' : 'Turn it for least support'}</button></>}</p>}
      {fixes?.chamfer && <p className="check-fix" data-testid="check-chamfer">{CHAMFER_HINT}</p>}
    </>}
  </section>;
}

function Issue({ issue, index, on, onShow, len, text }: { issue: ShownIssue; index: number; on: boolean; onShow: (i: number) => void; len: (mm: number) => string; text: (s: string) => string }) {
  const name = useId(), line = issueLine(issue, len);
  return <li className={'check-issue' + (on ? ' on' : '')} data-testid={'check-issue-' + index}>
    <div className="check-issue-head">
      <strong id={name}>{line.title}</strong>
      <span className={'tag ' + (issue.severity === 'fail' ? 'tag-error' : 'tag-warn')}>{line.badge}</span>
      <button type="button" className="btn small" aria-describedby={name} data-testid={'check-show-' + index} onClick={() => onShow(index)}>Show me</button>
    </div>
    <div>{text(issue.note)}</div>
    <div className="hint">{line.facts}</div>
  </li>;
}
