/** Words that would read backwards on the cookie, with the button that puts them right: beside "Flip picture" and wherever a file is saved. */
import type { NodeId } from '@charm-studio/document';
import { flipRight, mirrorCutter } from '../state/actions';
import { useApp } from '../state/app';
import { CUTTER_MISMATCH, mismatchedCutters, wordWarnings, backwardsNote, stampsBackwards, WORDS_BACKWARDS } from '../state/backwards';
import { Problem } from './Problem';

/** `on`: this stamp only. */
export function WordsBackwards({ on }: { on?: NodeId }) {
  const project = useApp((s) => s.project), ids = stampsBackwards(project, on === undefined ? undefined : [on]);
  const { mixed, flippable } = wordWarnings(project, ids);
  const cutters = mismatchedCutters(project, on);
  if (!ids.length && !cutters.length) return null;
  return (
    <div role="alert">
      {cutters.map(c => <Problem key={c.id} severity="warning" message={c.name + '. ' + CUTTER_MISMATCH} testId="cutter-mismatch">
        {!c.locked && <button type="button" className="btn btn-small" onClick={() => mirrorCutter(c.id)}>Mirror the cutter</button>}
      </Problem>)}
      {mixed.map((message, i) => <Problem key={i} severity="warning" message={message} testId="words-backwards" />)}
      {!!flippable.length && <Problem severity="warning" message={on ? WORDS_BACKWARDS : backwardsNote(project, flippable)} testId="words-backwards">
        <button type="button" className="btn btn-small" onClick={() => flipRight(flippable)}>Flip the picture</button>
      </Problem>}
    </div>
  );
}
