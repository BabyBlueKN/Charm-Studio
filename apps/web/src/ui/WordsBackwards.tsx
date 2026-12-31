/** Words that would read backwards on the cookie, with the button that puts them right: beside "Flip picture" and wherever a file is saved. */
import type { NodeId } from '@charm-studio/document';
import { flipRight } from '../state/actions';
import { useApp } from '../state/app';
import { backwardsNote, stampsBackwards, WORDS_BACKWARDS } from '../state/backwards';
import { Problem } from './Problem';

/** `on`: this stamp only. */
export function WordsBackwards({ on }: { on?: NodeId }) {
  const project = useApp((s) => s.project), ids = stampsBackwards(project, on === undefined ? undefined : [on]);
  if (!ids.length) return null;
  return (
    <div role="alert">
      <Problem severity="warning" message={on ? WORDS_BACKWARDS : `${backwardsNote(project, ids)} Flip the picture to put them right.`} testId="words-backwards">
        <button type="button" className="btn btn-small" onClick={() => flipRight(ids)}>Flip the picture</button>
      </Problem>
    </div>
  );
}
