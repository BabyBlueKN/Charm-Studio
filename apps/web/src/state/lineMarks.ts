/**
 * Line thickness, smooth lines and what is inside the chosen pieces (W-66). Every setting is worked
 * out from the piece as it was before the first change, so going back gives the old lines exactly.
 * What was asked is remembered here, not in the document: by the points it gave, so undo and redo
 * find it again, and any other edit makes the lines as they then are the new start. After opening a
 * file the lines in it are the start.
 */
import { create } from 'zustand';
import { isEffectivelyLocked, type CookieDesign, type DesignEntity, type NodeId, type StampNode } from '@charm-studio/document';
import type { Region } from '@charm-studio/contours';
import { docStore, toast } from './app';
import { designChecks } from './artworkSources';
import { designOf } from './designOf';
import { commitDesign } from './design';
import { asRegions, changeMarks, lineView, pieceShape, shapeKey, type LineChange, type LineFacts, type LineMark, type LineView, type PieceShape } from './designOps';
import { didNotWork } from './wording';
import { useWorkspace } from './workspace';

/** Marks by the points they gave. */
const memory = new Map<string, LineMark>();
/** Far more than anyone changes between two looks at the same piece. */
const MOST = 2000;
const keys = new WeakMap<DesignEntity, string>();
function keyOf(e: DesignEntity): string {
  let k = keys.get(e);
  if (!k) keys.set(e, (k = e.kind === 'stroke' ? `${e.widthMm}|${e.path.closed}|${shapeKey([{ outer: e.path.points.map((q) => [q.at[0], q.at[1]]), holes: [] }])}` : shapeKey(asRegions(e))));
  return k;
}
const plain = (e: DesignEntity): LineMark => ({ was: pieceShape(e), byMm: 0, smooth: 0, inside: 'drawn', ringMm: 0 });
/**
 * What was asked of these pieces; null where that is not known. A piece that kept its points whatever was
 * asked, such as a filled eye, cannot tell whether that was undone since: it goes along with the lines
 * that did change, or did not.
 */
function known(pieces: readonly DesignEntity[]): (LineMark | null)[] {
  const all = pieces.map((e) => memory.get(keyOf(e)) ?? null), silent = all.map((m, i) => !!m && shapeKeyOf(m.was) === keyOf(pieces[i]!));
  const telling = all.filter((_, i) => !silent[i]), ask = (m: LineMark | null) => m && `${m.byMm}|${m.smooth}`;
  if (!telling.length) return all;
  const count = new Map<string | null, number>();
  for (const m of telling) count.set(ask(m), (count.get(ask(m)) ?? 0) + 1);
  const most = [...count].sort((a, b) => b[1] - a[1])[0]![0], lead = telling.find((m) => ask(m) === most) ?? null;
  return all.map((m, i) => (!m || !silent[i] || count.has(ask(m)) ? m : lead && { ...m, byMm: lead.byMm, smooth: lead.smooth }));
}
const marksIn = (pieces: readonly DesignEntity[]): Record<string, LineMark> => { const k = known(pieces); return Object.fromEntries(pieces.map((e, i) => [e.id, k[i] ?? plain(e)])); };
function remember(e: DesignEntity, m: LineMark) {
  const k = keyOf(e);
  memory.delete(k);
  memory.set(k, m);
  if (memory.size > MOST) memory.delete(memory.keys().next().value!);
}

/**
 * What a mark gave, with the pieces that were around it then: asking for the same again gives the same
 * points at once, also when other pieces were changed along with it the first time.
 */
interface Given { around: string; shape: PieceShape }
const given = new Map<string, Given[]>();
const askOf = (m: LineMark) => `${shapeKeyOf(m.was)}|${m.byMm}|${m.smooth}|${m.inside}|${m.inside === 'hollow' ? m.ringMm : ''}`;
const wasKeys = new WeakMap<PieceShape, string>();
function shapeKeyOf(was: PieceShape): string {
  let k = wasKeys.get(was);
  if (!k) wasKeys.set(was, (k = keyOf({ kind: 'outer' in was ? 'shape' : 'stroke', ...was } as DesignEntity)));
  return k;
}
const around = (d: CookieDesign, e: DesignEntity) => d.entities.filter((x) => x !== e && !x.excluded).map(keyOf).sort().join();

function keepGiven(d: CookieDesign, marks: Readonly<Record<string, LineMark>>) {
  for (const e of d.entities) {
    const m = marks[e.id];
    if (!m) continue;
    const ask = askOf(m), one: Given = { around: around(d, e), shape: pieceShape(e) };
    const kept = [one, ...(given.get(ask) ?? []).filter((g) => g.around !== one.around)].slice(0, 4);
    given.delete(ask);
    given.set(ask, kept);
    if (given.size > MOST) given.delete(given.keys().next().value!);
  }
}

/** The design as these marks gave it before, when nothing around them has changed since. */
function givenBefore(design: CookieDesign, marks: Readonly<Record<string, LineMark>>): CookieDesign | null {
  const sets = Object.entries(marks).map(([id, m]) => [id, given.get(askOf(m)) ?? []] as const);
  for (let k = 0; k < 4; k++) {
    if (sets.some(([, g]) => !g.length)) return null;
    const shapes = new Map(sets.map(([id, g]) => [id, g[Math.min(k, g.length - 1)]!]));
    const d: CookieDesign = { ...design, entities: design.entities.map((e) => (shapes.has(e.id) ? ({ ...e, ...shapes.get(e.id)!.shape } as DesignEntity) : e)) };
    if (d.entities.every((e) => !shapes.has(e.id) || shapes.get(e.id)!.around === around(d, e))) return structuredClone(d);
  }
  return null;
}

/** The pieces whose lines the sliders of the whole picture change. */
const livePieces = (d: CookieDesign) => d.entities.filter((e) => !e.locked && !e.excluded);
/** What was asked of the lines of a picture, piece by piece; null for a piece where that is not known, such as after another edit. */
export const knownMarks = (d: CookieDesign): (LineMark | null)[] => known(livePieces(d));
/** Names for the points of each piece of a picture as they are, and as they were before the lines were changed (null: not known). */
export const pieceKeys = (d: CookieDesign): { now: string; mark: LineMark | null; was: string | null }[] => {
  const marks = knownMarks(d);
  return livePieces(d).map((e, i) => { const mark = marks[i]!; return { now: keyOf(e), mark, was: mark && shapeKeyOf(mark.was) }; });
};
/** Marks for a whole picture: with what was asked before, or with its lines as they are now for the start. */
export const marksFor = (d: CookieDesign, asTheyAre = false): Record<string, LineMark> =>
  (asTheyAre ? Object.fromEntries(livePieces(d).map((e) => [e.id, plain(e)])) : marksIn(livePieces(d)));

/** Give a stamp lines that were worked out beforehand, so that the sliders know them. False when the stamp cannot take them. */
export function putLines(stampId: NodeId, before: CookieDesign, after: CookieDesign, marks: Readonly<Record<string, LineMark>>, name: string): boolean {
  keepGiven(before, marksFor(before));
  if (!commitDesign(stampId, after, name).ok) return false;
  for (const e of (docStore.project.nodes[stampId] as StampNode).artwork.design!.entities) if (marks[e.id]) remember(e, marks[e.id]!);
  return true;
}

interface Open { stampId: NodeId; design: CookieDesign; /** The picture has no pieces yet: these are the ones it splits into, and a change makes them. */ split: StampNode['artwork'] | null; ids: string[]; marks: Record<string, LineMark> }
interface LinesState {
  open: Open | null;
  facts: LineFacts | null;
  /** Asked for and not in the design yet: the sliders show it already. */
  asked: LineChange | null;
  /** New outlines, drawn over the stamp while a slider moves. */
  ghost: { stampId: NodeId; ids: string[]; regions: Region[] } | null;
}
export const useLines = create<LinesState>(() => ({ open: null, facts: null, asked: null, ghost: null }));
const { getState, setState } = useLines;

/** Measure these pieces, unless they are the ones that are open. `design`: where a picture without pieces was split into them. */
export function openLines(stamp: StampNode, ids: readonly string[], design = designOf(stamp)): void {
  const was = getState().open;
  if (was?.design === design && was.ids.join() === ids.join()) return;
  const pieces = design.entities.filter((e) => ids.includes(e.id) && !e.locked && !e.excluded);
  const open: Open = { stampId: stamp.id, design, split: stamp.artwork.design ? null : stamp.artwork, ids: [...ids], marks: marksIn(pieces) };
  // The same pieces after a change of their own: what is known stays on screen until it is measured again.
  const same = was?.stampId === stamp.id && was.ids.join() === ids.join();
  setState({ open, ghost: null, ...(same ? {} : { facts: null, asked: null }) });
  if (!pieces.length) return;
  designChecks().openLines(design, open.marks).then(
    (facts) => { if (getState().open === open) setState({ facts }); },
    (e) => { if (getState().open === open) toast(didNotWork('Measuring the lines', e), 'error'); },
  );
}

/** What the sliders show now, with what is being worked on. */
export function shownLines(s: Pick<LinesState, 'open' | 'facts' | 'asked'>): LineView | null {
  if (!s.open || !s.facts) return null;
  return lineView(s.asked ? changeMarks(s.open.marks, s.facts, s.asked) : s.open.marks, s.facts);
}

let drawing = false, wanted: LineChange | null = null;
/** Draw the outlines a slider would give. Steps that come faster than they can be worked out are left out; the last one is not. */
export async function previewLines(change: LineChange | null): Promise<void> {
  wanted = change;
  if (!change) return setState({ ghost: null });
  if (drawing) return;
  drawing = true;
  try {
    while (wanted) {
      const now: LineChange = wanted, open = getState().open;
      wanted = null;
      if (!open || working) break;
      const regions = await designChecks().previewLines({ ...getState().asked, ...now });
      if (getState().open === open) setState({ ghost: { stampId: open.stampId, ids: open.ids, regions } });
    }
  } catch {
    // Only the drawing over the stamp is missing; letting go still makes the change, or says why not.
  } finally {
    drawing = false;
  }
}

let working = false, next: LineChange | null = null;
/** Once what was asked of the lines is in the design, or could not be done. */
export const linesDone = (): Promise<void> => new Promise((done) => {
  if (!working) return done();
  const stop = useLines.subscribe((s) => { if (!s.asked) { stop(); done(); } });
});
/** Make the change, in one undo step. What comes in while one is worked out is taken together as the next. */
export async function setLines(change: LineChange): Promise<void> {
  wanted = null;
  setState((s) => ({ asked: { ...s.asked, ...change } }));
  next = { ...next, ...change };
  if (working) return;
  working = true;
  try {
    while (next) {
      const now: LineChange = next;
      next = null;
      if (!(await make(now))) break;
    }
  } finally {
    working = false;
    next = null;
    setState({ asked: null, ghost: null });
  }
}

const label = (c: LineChange) => (c.smooth !== undefined && c.widthMm !== undefined ? 'Lines' : c.inside ? { drawn: 'Inside as drawn', filled: 'Fill in', hollow: 'Make hollow' }[c.inside] : c.smooth !== undefined ? 'Smooth lines' : 'Line thickness');

async function make(change: LineChange): Promise<boolean> {
  const { open, facts } = getState();
  if (!open || !facts) return false;
  const n = docStore.project.nodes[open.stampId];
  if (n?.kind !== 'stamp' || (open.split ? n.artwork !== open.split : n.artwork.design !== open.design)) return false;
  if (isEffectivelyLocked(docStore.project, n.id)) return toast(`${n.name} is locked. Unlock it to change it.`, 'error'), false;
  const marks = changeMarks(open.marks, facts, change), chosen = useWorkspace.getState().pieceSel;
  try {
    keepGiven(open.design, open.marks);
    const design = givenBefore(open.design, marks) ?? await designChecks().applyLines(open.design, marks);
    if (docStore.project.nodes[open.stampId] !== n) throw new Error('The picture changed while this ran. Try again.');
    const before = new Map(open.design.entities.map((e) => [e.id, keyOf(e)]));
    const changed = design.entities.filter((e) => marks[e.id] && keyOf(e) !== before.get(e.id));
    if (!changed.length) {
      if (JSON.stringify(marks) !== JSON.stringify(open.marks)) toast(change.widthMm !== undefined ? 'These lines have no room to change.' : change.smooth !== undefined ? 'These lines are smooth already.' : 'Nothing changed.', 'info');
      return true;
    }
    // A piece clicked while this was worked out stays the chosen one.
    const sel = useWorkspace.getState().pieceSel, same = sel.stampId === chosen.stampId && sel.ids.join() === chosen.ids.join();
    const r = commitDesign(open.stampId, design, label(change));
    if (!r.ok) return toast(r.message, 'error'), false;
    const now = docStore.project.nodes[open.stampId] as StampNode;
    for (const e of now.artwork.design!.entities) if (marks[e.id]) remember(e, marks[e.id]!);
    // Chosen pieces stay chosen; the lines of a whole stamp are changed without choosing any.
    if (same && chosen.stampId === open.stampId) useWorkspace.setState({ pieceSel: chosen });
    if (getState().open === open) openLines(now, open.ids);
    return true;
  } catch (e) {
    toast(didNotWork('Changing the lines', e), 'error');
    return false;
  }
}
