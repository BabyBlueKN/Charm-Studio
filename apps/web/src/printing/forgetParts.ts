/** What was chosen on the Print page for parts that are no longer there: their settings, whether they were printed already, where their purge pieces stand, and the plates they were put on. */
import { forgetPlaces } from './handPlaces';
import { ownOf, setOwn, splitSubject } from './ownPrint';
import { leaveOut, leftOutOf } from './printedAlready';
import { piecesOf, putPiece } from './purgePlaces';

/** `gone`: the keys of these parts. Another cut makes parts under the same keys, and those begin anew. What was changed for all parts stays. */
export function forgetParts(id: string | null, gone: (key: string) => boolean): void {
  const subject = splitSubject(id), own = ownOf(subject), left = leftOutOf(subject);
  if (Object.keys(own.parts).some(gone)) setOwn(subject, { ...own, parts: Object.fromEntries(Object.entries(own.parts).filter(([k]) => !gone(k))) });
  if (left.done.some(gone)) leaveOut(subject, { done: left.done.filter((k) => !gone(k)) }, splitSubject(null));
  for (const k of Object.keys(piecesOf(subject)).filter(gone)) putPiece(subject, k, null);
  forgetPlaces(subject, gone);
}
