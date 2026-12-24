/**
 * The first thing the app learns (W-72a): Line thickness and Smooth lines after a picture was imported
 * in Cookie Cutter. The import itself knows nothing of it. Once the set stands there, its lines are
 * measured and, when the last pictures say so, changed as the sliders would change them, in one undo
 * step of its own. What the person left them at is kept when the design is saved, exported or taken to
 * printing: not while a slider moves, and not when the design is closed without any of these.
 */
import { create } from 'zustand';
import { hashString } from '@charm-studio/core';
import { isEffectivelyLocked, profileBounds, type NodeId, type Project, type StampNode } from '@charm-studio/document';
import { PLAN_STEP_MM } from '@charm-studio/contours';
import type { Decision } from '@charm-studio/learning';
import { usePrinting } from '../printing/printing';
import { docStore, kernel, useApp } from './app';
import { designChecks } from './artworkSources';
import { designOf } from './designOf';
import { changeMarks, lineView, shapeKey, shareThatFollows, startWidth, type LineChange, type LineFacts, type LineMark } from './designOps';
import { isLearning, keepDecisions, LINE_SMOOTH, LINE_WIDTH, onForget, startValue } from './learning';
import { knownMarks, linesDone, marksFor, pieceKeys, putLines, useLines } from './lineMarks';
import { useUiMode } from './uiMode';

/** A picture whose lines are watched until the person has decided. Null: this setting is not. */
interface Watched {
  kind: 'photo' | 'drawing';
  stamp: 'deboss' | 'emboss';
  sizeMm: number;
  /** Some of the pieces as they were imported, by the names of their points. */
  made: string[];
  width: { usual: number; start: number } | null;
  /** `now`: what is known of it, also after an edit that gave the pieces other points. */
  smooth: { usual: number; start: number; now: number } | null;
  /** The outlines that were decided on last. */
  done?: string;
}
const KEY = 'charm-studio:learning-open', MOST = 60, PIECES = 40;

/** Names of designs and parts stay out of what is kept: this only tells whether it is the same one. */
const codeOf = (stampId: NodeId, project: Project = docStore.project) => `p-${hashString(`${project.id}/${stampId}`)}`;
const outlines = (n: StampNode) => shapeKey(n.artwork.detail);
const sizeOf = (n: StampNode) => { const b = profileBounds(n.artwork.silhouette, 1); return Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]); };

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
function isWatched(v: unknown): v is Watched {
  if (typeof v !== 'object' || v === null) return false;
  const w = v as Partial<Watched>;
  return (w.kind === 'photo' || w.kind === 'drawing') && (w.stamp === 'deboss' || w.stamp === 'emboss') && num(w.sizeMm) && w.sizeMm > 0 && Array.isArray(w.made)
    && (w.width === null || (num(w.width?.usual) && num(w.width.start))) && (w.smooth === null || (num(w.smooth?.usual) && num(w.smooth.start) && num(w.smooth.now)));
}

function read(): Map<string, Watched> {
  try {
    const kept: unknown = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]');
    return new Map(Array.isArray(kept) ? kept.filter((x): x is [string, Watched] => Array.isArray(x) && typeof x[0] === 'string' && isWatched(x[1])) : []);
  } catch {
    return new Map();
  }
}
/** Read again each time: another window has pictures of its own. */
function change(edit: (all: Map<string, Watched>) => void): void {
  const all = read();
  edit(all);
  try {
    if (all.size) globalThis.localStorage?.setItem(KEY, JSON.stringify([...all].slice(-MOST)));
    else globalThis.localStorage?.removeItem(KEY);
  } catch {
    /* private mode or full: these decisions are not kept */
  }
}
const put = (code: string, w: Watched) => change((all) => { all.delete(code); all.set(code, w); });

/** Learned values that a picture started with, for the line under the sliders. Until the page is loaded again: the way back needs the lines as they were. */
export interface Start { from: number; width?: { usual: number; start: number }; smooth?: { usual: number; start: number } }
export const useStarts = create<Record<NodeId, Start>>(() => ({}));

onForget.add((about) => {
  if (!read().size) return;
  change((all) => {
    for (const [code, w] of all) {
      if (about === undefined || about === LINE_WIDTH.about) w.width = null;
      if (about === undefined || about === LINE_SMOOTH.about) w.smooth = null;
      if (!w.width && !w.smooth) all.delete(code);
    }
  });
});

const situationOf = (w: Pick<Watched, 'kind' | 'stamp' | 'sizeMm'>): Decision['situation'] => ({ kind: w.kind, stamp: w.stamp, sizeMm: Math.round(w.sizeMm * 10) / 10 });
const stampAt = (id: NodeId): StampNode | null => { const n = docStore.project.nodes[id]; return n?.kind === 'stamp' ? n : null; };
const problems = (id: NodeId): string[] => { const r = useApp.getState().results.get(id); return [...(r?.error ? [r.error] : []), ...(r?.issues ?? []).filter((i) => i.severity !== 'info').map((i) => i.message)]; };

/** A learned thickness is for all lines alike: at least this share of them must be able to follow. */
const ALIKE = 0.95;
/** The share is measured, and unsteady for small steps: what follows a longer way follows a shorter one too. */
const following = (f: LineFacts, byMm: number): number => {
  const steps = (byMm < 0 ? f.thinner : f.thicker).length * PLAN_STEP_MM, ways: number[] = [];
  for (let by = Math.abs(byMm); by < steps + 1e-6; by += PLAN_STEP_MM) ways.push(shareThatFollows(f, Math.sign(byMm) * by));
  return Math.max(0, ...ways);
};

/** The learned change that these lines can follow together; a thickness that some have no room for comes nearer to the usual one. */
export function changeFor(marks: Record<string, LineMark>, facts: LineFacts, situation: Decision['situation']): { change: LineChange; start: Start } | null {
  const plain = lineView(marks, facts), usual = startWidth(facts), start: Start = { from: 0 }, out: LineChange = {};
  if (usual !== null) {
    const l = startValue({ ...LINE_WIDTH, min: Math.max(LINE_WIDTH.min, plain.ends[0]), max: plain.ends[1] }, situation, usual);
    let v = l.value;
    while (l.learned && Math.abs(v - usual) > 0.05 && following(facts, (v - usual) / 2) < ALIKE) v = Math.round((v + (v > usual ? -0.1 : 0.1)) * 10) / 10;
    if (l.learned && Math.abs(v - usual) > 0.05) { out.widthMm = v; start.width = { usual, start: v }; start.from = l.from; }
  }
  const s = startValue(LINE_SMOOTH, situation, 0);
  if (s.learned && facts.rough) { out.smooth = s.value / 100; start.smooth = { usual: 0, start: s.value }; start.from = Math.max(start.from, s.from); }
  return start.from ? { change: out, start } : null;
}

/** Call when a picture was imported into this stamp. Whatever goes wrong here leaves the picture as it was imported. */
export async function startLines(stampId: NodeId): Promise<void> {
  const n = stampAt(stampId), code = codeOf(stampId);
  if (!n || !isLearning()) return;
  // Another picture in the same stamp: what was known is about the one before.
  change((all) => all.delete(code));
  useStarts.setState((s) => Object.fromEntries(Object.entries(s).filter(([id]) => id !== stampId)), true);
  if (!n.artwork.source || useUiMode.getState().mode !== 'simple') return;
  const epoch = docStore.loadEpoch, { artwork } = n;
  try {
    const design = designOf(n), marks = marksFor(design, true), facts = await designChecks().openLines(design, marks);
    // Switched off while the lines were measured.
    if (!isLearning()) return;
    // The kind of file says it: a drawing has exact lines, all else was traced.
    const base = { kind: n.artwork.source.kind === 'svg' ? 'drawing' as const : 'photo' as const, stamp: n.settings.mode, sizeMm: sizeOf(n) };
    const usual = startWidth(facts), w: Watched = { ...base, made: pieceKeys(design).slice(0, PIECES).map((p) => p.now), width: usual === null ? null : { usual, start: usual }, smooth: { usual: 0, start: 0, now: 0 } };
    put(code, w);
    const found = changeFor(marks, facts, situationOf(base));
    if (!found) return;
    const next = changeMarks(marks, facts, found.change);
    const [lines, thinBefore] = await Promise.all([designChecks().applyLines(design, next), designChecks().thinPieces(design)]);
    // Never more that is too thin to print than there was.
    if ((await designChecks().thinPieces(lines)).length > thinBefore.length) return;
    // The set as it was imported is seen first, and what is said about it is known.
    await kernel.whenIdle();
    const same = () => docStore.loadEpoch === epoch && stampAt(stampId)?.artwork === artwork;
    // Someone who is at the sliders already has decided.
    const { asked, ghost } = useLines.getState();
    if (asked || ghost || !same() || !isLearning() || isEffectivelyLocked(docStore.project, stampId)) return;
    const said = problems(stampId);
    if (!putLines(stampId, design, lines, next, 'Lines from your last pictures')) return;
    const step = docStore.historyMark();
    put(code, { ...w, ...(found.start.width && { width: found.start.width }), ...(found.start.smooth && { smooth: { ...found.start.smooth, now: found.start.smooth.start } }) });
    useStarts.setState({ [stampId]: found.start });
    // The checks on the finished stamp are fixed rules: lines that bring a new warning go back.
    const mine = docStore.project;
    await kernel.whenIdle();
    if (docStore.project === mine && docStore.historyMark() === step && problems(stampId).some((p) => !said.includes(p))) {
      docStore.undo();
      put(code, w);
      useStarts.setState((s) => Object.fromEntries(Object.entries(s).filter(([id]) => id !== stampId)), true);
    }
  } catch {
    // A start value is a help, not a step of the import: the lines are as they were imported.
  }
}

/**
 * What Smooth lines is at for most of the picture (%); null when nothing tells. A piece as it was
 * imported has 0. After another edit, such as a new cookie size, the slider starts at 0 again for lines
 * that were smoothed before, so 0 says nothing then.
 */
function smoothNow(n: StampNode, w: Watched): number | null {
  const votes = new Map<number, number>();
  for (const { now, mark, was } of pieceKeys(designOf(n))) {
    const v = mark ? (mark.smooth > 0 || w.made.includes(was!) ? Math.round(mark.smooth * 100) : null) : w.made.includes(now) ? 0 : null;
    if (v !== null) votes.set(v, (votes.get(v) ?? 0) + 1);
  }
  return [...votes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;
}

// Any other edit gives the pieces points that the sliders do not know; what was asked before still holds then.
const seen = new Map<NodeId, StampNode['artwork']>();
docStore.subscribe((project) => {
  // The sliders name the points they gave right after they put them into the design.
  if (isLearning()) queueMicrotask(() => watchLines(project));
});
function watchLines(project: Project): void {
  let all: Map<string, Watched> | null = null;
  for (const n of Object.values(project.nodes)) {
    if (n.kind !== 'stamp' || seen.get(n.id) === n.artwork) continue;
    seen.set(n.id, n.artwork);
    const code = codeOf(n.id, project), w = (all ??= read()).get(code);
    if (!w?.smooth) continue;
    const now = smoothNow(n, w);
    if (now !== null && now !== w.smooth.now) put(code, { ...w, smooth: { ...w.smooth, now } });
  }
}

let last: Promise<void> = Promise.resolve();
/** The design is kept as it is now: its lines are what the person decided. */
export function keepLines(): Promise<void> {
  const { id } = docStore.project;
  return (last = last.then(linesDone).then(() => keepNow(id)).catch(() => undefined));
}

async function keepNow(projectId: string): Promise<void> {
  // Another design was opened meanwhile: nothing was decided about that one.
  if (!isLearning() || docStore.project.id !== projectId) return;
  const all = read(), found: [string, Watched, StampNode][] = [];
  for (const n of Object.values(docStore.project.nodes)) {
    const code = codeOf(n.id), w = all.get(code);
    if (w && n.kind === 'stamp' && w.done !== outlines(n)) found.push([code, w, n]);
  }
  for (const [code, w, n] of found) {
    const known = n.artwork.design ? knownMarks(n.artwork.design) : [], one = known[0];
    const design = designOf(n), alike = !!one && known.every((m) => m && m.byMm === one.byMm);
    const marks = marksFor(design, !alike);
    // A bigger cookie has thicker lines without anyone asking for them: the rule would have given those too.
    const size = sizeOf(n) / w.sizeMm, k = Math.abs(size - 1) < 0.03 ? 1 : size;
    const widthMm = w.width && lineView(marks, await designChecks().openLines(design, marks)).widthMm;
    const about = { of: code, situation: situationOf({ ...w, sizeMm: sizeOf(n) }) }, r = (v: number) => Math.round(v * k * 1000) / 1000;
    // Forgotten, or switched off, while the lines were measured.
    const now = read().get(code);
    if (!now || !isLearning()) continue;
    keepDecisions([
      ...(now.width && widthMm ? [{ ...about, about: LINE_WIDTH.about, usual: r(now.width.usual), proposed: r(now.width.start), kept: widthMm }] : []),
      ...(now.smooth ? [{ ...about, about: LINE_SMOOTH.about, usual: now.smooth.usual, proposed: now.smooth.start, kept: now.smooth.now }] : []),
    ]);
    put(code, { ...now, done: outlines(n) });
  }
}

// Going on to printing leaves the step where the lines are made.
useUiMode.subscribe((s, before) => { if (s.tab === 'print' && before.tab !== 'print' && s.from !== 'splitter') void keepLines(); });
usePrinting.subscribe((s, before) => { if (s.exportOpen && !before.exportOpen) void keepLines(); });
