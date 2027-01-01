/**
 * The kernel's notes about a part, said the way a baker would (docs/design/FRIENDLY_UI.md, rule 7):
 * what happened, whether it matters and what to do. The engine's own sentence is never dropped: it
 * is `detail`, shown under "Details". A code that is not listed here keeps its own sentence.
 */
import { joinPieceNotes } from '../state/pieceNotes';

export type Severity = 'info' | 'warning' | 'error';
/** A change the panel can offer as a button. */
export type NoticeFix = 'fit-stamp' | 'no-handle' | 'thicker' | 'same-depth' | 'widen' | 'apart' | 'no-lock' | 'undo';
/** What a small change of the picture should bring about: the part can be made, or the open space of the cookie is cut out. */
export type WayOutGoal = 'made' | 'opens';
export interface PlainNotice {
  severity: Severity;
  text: string;
  /** The engine's sentence with the measurements; absent when `text` already is that sentence. */
  detail?: string;
  fix?: NoticeFix;
  /** The pieces it is about: a piece with its neighbors, or several such groups. */
  pieces?: number[][];
  /** Open space of the cookie is not cut out; a larger cookie may bring it back. */
  opens?: true;
  /** It was made, but not well enough to print; another size of the cookie may solve it. */
  resize?: true;
}

const PLAIN: Record<string, { text: string; fix?: NoticeFix; opens?: true; resize?: true }> = {
  'backing-grown-for-recess': { text: 'The stamp was made a little wider so the handle fits.' },
  'backing-bridged': { text: 'Separate parts of the picture were joined into one stamp.' },
  'separate-cookies': { text: 'This picture has more than one cookie, and they were joined into one. You can also give each its own stamp and cutter. They keep their size. The drawing behind the picture and a handle you placed by hand go away then; Undo brings them back.', fix: 'apart' },
  'draft-reduced': { text: 'Some lines are close together, so their sides are a little steeper.' },
  'cutter-outer-only': { text: 'The cutter cuts the outside of the cookie only. Openings inside the shape are not cut out.' },
  'cutter-pocket-filled': { text: 'A narrow gap in the cookie shape is too tight to cut, so the cutter is solid there.' },
  'cutter-gap-joined': { text: 'Two sides of this cookie are so close together that no wall fits between them, so the cookie stays in one piece there. A bigger cookie gives them more room.' },
  'cutter-space-closed': { text: 'A gap in the cookie closes up. The open space behind it is not cut out. Try a bigger cookie.', opens: true },
  'cutter-space-pressed': { text: 'The cutter presses the dough flat here instead of cutting it out. Try a bigger cookie.', opens: true },
  'cutter-blade-thin': { text: 'The wall of the cutter is much too thin in one place and would break. It is red on the cutter. Two sides of the cookie are too close together there. Make the cookie a little bigger, or change its edge there.', resize: true },
  'cutter-slot-narrow': { text: 'There is a gap between two walls of the cutter that is too narrow to print. It is red on the cutter. Two sides of the cookie are too close together there. Make the cookie a little bigger, or change its edge there.', resize: true },
  'detail-lost': { text: 'A small piece of the picture is left out of the stamp, because a piece of another depth lies too close to it. Choose the stamp to see the place in red. Move the pieces apart, or give them the same depth.', fix: 'same-depth' },
  'outline-crosses': { text: 'A line of the picture crosses itself, and everything it goes round is raised. Choose the stamp to see the place in red, and look whether the picture is as you want it.' },
  'cutter-edge-corners': { text: 'In tight inside corners the cutting edge is a little thicker. The cookie shape has not changed.' },
  'thin-dough': { text: 'Part of this cookie is very thin, and the dough may tear there. It is red on the cookie beside the cutter. Make it wider, or make the cookie bigger.', fix: 'widen' },
  'delicate-engraving': { text: 'The picture has very fine lines, and dough can stick in them. Press one test cookie first, or make the picture less deep.' },
  'recess-no-room': { text: 'There is no room for the handle, so this stamp has no hole for it. Make the cookie bigger, or leave the hole out.', fix: 'no-handle' },
  'backing-recess-growth': { text: 'There is no room for the handle, so this stamp has no hole for it. Make the cookie bigger, or leave the hole out.', fix: 'no-handle' },
  'backing-recess-size': { text: 'There is no room for the handle at the stamp size you chose, so this stamp has no place to attach it.', fix: 'fit-stamp' },
  'recess-manual-no-fit': { text: 'The handle does not fit at the place you chose, so this stamp has no hole for it. Move it, or leave the hole out.', fix: 'no-handle' },
  'recess-too-deep': { text: 'The stamp is too thin to attach the handle. Make the stamp thicker.', fix: 'thicker' },
  'recess-hits-engraving': { text: 'The place for the handle cuts into the picture. Make the stamp thicker, or the picture less deep.', fix: 'thicker' },
  'remaining-too-thin': { text: 'The stamp is too thin behind the picture and could break. Make the stamp thicker, or the picture less deep.', fix: 'thicker' },
  'v6-remaining': { text: 'The stamp is too thin where the handle goes in and could break. Make the stamp thicker, or the picture less deep.', fix: 'thicker' },
  'v6-fit': { text: 'The handle does not fit on this stamp. Make the cookie bigger, or leave the hole out and glue on a flat handle.', fix: 'no-handle' },
  'height-overlap': { text: 'Two pieces overlap but press to different depths. Move them apart, or give them the same depth.', fix: 'same-depth' },
  'detail-off-backing': { text: 'Part of the picture is outside the stamp. Move it inside the cookie shape.' },
  'backing-too-small': { text: 'The stamp is too small for the picture.', fix: 'fit-stamp' },
  'design-hollow-closed': { text: 'A hollow piece is too narrow to stay hollow, so it is solid.' },
};

export function plainNotice(i: { severity: Severity; code: string; message: string }): PlainNotice {
  // One code, two meanings: a piece with nothing in it, or a stamp with no picture at all.
  if (i.code === 'design-empty') {
    return i.severity === 'error'
      ? { severity: i.severity, text: 'There is no picture on this stamp. Add a shape, words or a picture.', detail: i.message }
      : { severity: i.severity, text: 'One piece of the picture is empty and was left out.', detail: i.message };
  }
  // The lock has several reasons, each already said in plain words.
  if (i.code === 'lock-fit') return { severity: i.severity, text: i.message, fix: 'no-lock' };
  const p = PLAIN[i.code];
  return p ? { severity: i.severity, ...p, detail: i.message } : { severity: i.severity, text: i.message };
}

/** The part cannot be made or is too thin to print, or a large open space of the cookie is not cut out, and a small change of the picture may solve it: the panel looks for one (`state/wayOut.ts`). */
export const mayHaveWayOut = (n: PlainNotice): WayOutGoal | null =>
  n.severity === 'error' && (n.resize || n.fix === 'undo' || n.fix === 'no-lock' || n.fix === 'no-handle') ? 'made' : n.severity === 'warning' && n.opens ? 'opens' : null;

const ORDER: Record<Severity, number> = { error: 0, warning: 1, info: 2 };

/** Every note about a part, most serious first; the same sentence is said once, with every detail. */
export function partNotices(result: { error?: string; issues?: readonly { severity: Severity; code: string; message: string; pieces?: number[] }[] } | undefined): PlainNotice[] {
  if (!result) return [];
  const out: PlainNotice[] = [];
  for (const i of joinPieceNotes(result.issues ?? [])) {
    const n = plainNotice(i);
    if (i.groups || i.code === 'cutter-space-closed') {
      out.push(i.groups ? { ...n, ...(i.each && { text: i.message, detail: i.each.join(' ') }), pieces: i.groups } : n);
      continue;
    }
    const same = out.find((x) => x.text === n.text && x.severity === n.severity);
    if (!same) out.push(n);
    else if (n.detail && !same.detail?.includes(n.detail)) same.detail = [same.detail, n.detail].filter(Boolean).join(' ');
  }
  if (result.error && !out.length) out.push({ severity: 'error', text: 'This part could not be made. Undo your last change to go back.', detail: result.error, fix: 'undo' });
  return out.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
}
